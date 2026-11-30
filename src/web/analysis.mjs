export function parseCsv(text) {
  const rows = [[]];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const character = text[i];
    if (character === '"') {
      if (quoted && text[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        quoted = !quoted;
      }
    } else if (!quoted && (character === ',' || character === '\n')) {
      rows.at(-1).push(field);
      field = '';
      if (character === '\n') rows.push([]);
    } else if (character !== '\r' || quoted) {
      field += character;
    }
  }
  if (quoted) throw new Error('Unclosed CSV field');
  if (field || rows.at(-1).length) rows.at(-1).push(field);
  const headers = rows.shift();
  return rows.filter(row => row.length).map(row => {
    if (row.length !== headers.length) throw new Error('Unexpected CSV row length');
    return Object.fromEntries(headers.map((key, i) => [key.replace(/^\uFEFF/, ''), row[i]]));
  });
}

const number = value => value && Number.isFinite(Number(value)) ? Number(value) : null;
const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;

export function prepareData(majorRows, occupationRows) {
  const occupations = new Map();
  const links = new Set();
  for (const row of occupationRows) {
    const key = `${row.cip4}/${row.soc}`;
    if (!row.cip4 || !row.soc || links.has(key)) throw new Error(`Invalid occupation link: ${key}`);
    links.add(key);
    if (!occupations.has(row.cip4)) occupations.set(row.cip4, []);
    occupations.get(row.cip4).push({
      id: row.soc, name: row.occupation, exposure: number(row.ai_exposure)
    });
  }
  const keys = new Set();
  const majors = majorRows.map(row => {
    if (!row.cip4 || keys.has(row.cip4)) throw new Error(`Invalid major ID: ${row.cip4}`);
    keys.add(row.cip4);
    const linked = occupations.get(row.cip4) ?? [];
    const scores = linked.map(occupation => occupation.exposure).filter(Number.isFinite);
    const low = scores.length ? Math.min(...scores) : null;
    const high = scores.length ? Math.max(...scores) : null;
    return {
      id: row.cip4, name: row.field_of_study, field: row.broad_field_short,
      salary: number(row.median_starting_salary), salary4: number(row.median_salary_4yr),
      exposure: number(row.ai_exposure), language: number(row.ai_exposure_language),
      image: number(row.ai_exposure_image), institutions: number(row.n_institutions),
      graduates: number(row.n_graduates), occupations: linked, breadth: linked.length,
      low, high, spread: scores.length ? high - low : null
    };
  });
  if (!majors.length || [...occupations.keys()].some(id => !keys.has(id))) {
    throw new Error('Major IDs do not match the occupation crosswalk');
  }
  return majors;
}

function standardize(rows) {
  return rows[0].map((_, column) => {
    const values = rows.map(row => row[column]).filter(Number.isFinite);
    const average = values.length ? mean(values) : 0;
    const deviation = Math.sqrt(mean(values.map(value => (value - average) ** 2))) || 1;
    return rows.map(row => ((row[column] ?? average) - average) / deviation);
  });
}

const projectionFeatures = ['salary', 'salary4', 'exposure', 'language', 'image', 'breadth', 'low', 'high', 'spread'];
const dot = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0);

function leadingComponents(matrix) {
  const components = [];
  for (let axis = 0; axis < 2; axis++) {
    let vector = matrix.map((_, i) => Math.sin(i + 1 + axis));
    for (let step = 0; step < 160; step++) {
      const next = matrix.map(row => dot(row, vector));
      for (const component of components) {
        const overlap = dot(next, component);
        component.forEach((value, i) => { next[i] -= overlap * value; });
      }
      const norm = Math.hypot(...next);
      if (norm < 1e-10) {
        vector = matrix.map(() => 0);
        break;
      }
      vector = next.map(value => value / norm);
    }
    components.push(vector);
  }
  return components;
}

export function project(majors) {
  const columns = standardize(majors.map(major => projectionFeatures.map(key => major[key])));
  const covariance = columns.map(a => columns.map(b => dot(a, b) / majors.length));
  const components = leadingComponents(covariance);
  const totalVariance = covariance.reduce((sum, row, i) => sum + row[i], 0);
  return {
    points: majors.map((_, i) => components.map(vector => dot(vector, columns.map(column => column[i])))),
    explained: components.map(vector => totalVariance ? dot(vector, covariance.map(row => dot(row, vector))) / totalVariance : 0)
  };
}

export function compositeDistances(majors, overlapWeight = 0.3) {
  const columns = standardize(majors.map(major => projectionFeatures.map(key => major[key])));
  const occupations = majors.map(major => new Set(major.occupations.map(item => item.id)));
  const distances = majors.map(() => new Float64Array(majors.length));
  for (let i = 0; i < majors.length; i++) {
    for (let j = 0; j < i; j++) {
      const numeric = Math.sqrt(mean(columns.map(column => (column[i] - column[j]) ** 2)));
      const intersection = [...occupations[i]].filter(id => occupations[j].has(id)).length;
      const union = occupations[i].size + occupations[j].size - intersection;
      const overlapDistance = union ? 1 - intersection / union : 0;
      distances[i][j] = distances[j][i] = (1 - overlapWeight) * numeric + overlapWeight * overlapDistance;
    }
  }
  return distances;
}

export function projectMds(distances) {
  const squared = distances.map(row => row.map(value => value ** 2));
  const rowMeans = squared.map(mean);
  const grandMean = mean(rowMeans);
  const gram = squared.map((row, i) => row.map((value, j) => -0.5 * (value - rowMeans[i] - rowMeans[j] + grandMean)));
  const coordinates = leadingComponents(gram).map(vector => {
    const eigenvalue = dot(vector, gram.map(row => dot(row, vector)));
    return vector.map(value => value * Math.sqrt(Math.max(0, eigenvalue)));
  });
  return distances.map((_, i) => coordinates.map(axis => axis[i]));
}

export function neighborhoodRecall(distances, points, k = 10) {
  const nearest = (row, index) => Array.from(row, (value, id) => ({ id, value }))
    .filter(item => item.id !== index)
    .sort((a, b) => a.value - b.value || a.id - b.id)
    .slice(0, k).map(item => item.id);
  return mean(points.map((point, i) => {
    const expected = new Set(nearest(distances[i], i));
    const observed = nearest(points.map(other => Math.hypot(point[0] - other[0], point[1] - other[1])), i);
    return observed.filter(id => expected.has(id)).length / expected.size;
  }));
}

export function nearestMajors(majors, selected, limit = 6) {
  const features = ['salary', 'salary4', 'breadth'].filter(key => selected[key] != null);
  const comparable = majors.filter(major => features.every(key => major[key] != null));
  const columns = standardize(comparable.map(major => features.map(key => major[key])));
  const anchor = comparable.indexOf(selected);
  return comparable.flatMap((major, index) => major === selected || major.exposure == null ? [] : [{
    major,
    distance: Math.hypot(...columns.map(column => column[index] - column[anchor])),
    difference: major.exposure - selected.exposure
  }]).sort((a, b) => a.distance - b.distance || a.major.name.localeCompare(b.major.name)).slice(0, limit);
}

export function aboveThreshold(major, threshold) {
  const scores = major.occupations.map(occupation => occupation.exposure).filter(Number.isFinite);
  const count = scores.filter(score => score > threshold).length;
  return { count, total: scores.length, share: scores.length ? count / scores.length : null };
}
