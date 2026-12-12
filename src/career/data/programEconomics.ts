export interface ProgramEconomics {
  readonly basePersonnelBudget: number;
  readonly clout: number;
}

const rows: readonly [string, number, number][] = [
  ['alabama',51,99],['arkansas',34,72],['auburn',44,87],['florida',46,92],['georgia',52,96],['kentucky',38,70],['lsu',56,94],['mississippi',43,80],['mississippi-state',31,64],['missouri',40,76],['oklahoma',47,93],['south-carolina',39,77],['tennessee',47,89],['texas',64,98],['texas-am',62,87],['vanderbilt',37,61],
  ['illinois',35,68],['indiana',43,82],['iowa',36,78],['maryland',31,62],['michigan',49,96],['michigan-state',35,78],['minnesota',33,68],['nebraska',41,86],['northwestern',31,58],['ohio-state',55,98],['penn-state',46,91],['purdue',29,58],['rutgers',31,59],['oregon',58,90],['ucla',39,79],['usc',53,95],['washington',40,84],['wisconsin',38,83],
  ['boston-college',29,60],['california',32,70],['clemson',44,89],['duke',33,62],['florida-state',42,87],['georgia-tech',32,68],['louisville',37,72],['miami',56,88],['north-carolina',41,80],['nc-state',34,70],['pittsburgh',33,72],['smu',40,72],['stanford',34,72],['syracuse',31,64],['virginia',33,67],['virginia-tech',36,79],['wake-forest',27,52],
  ['arizona',34,68],['arizona-state',36,72],['baylor',34,70],['byu',37,77],['ucf',34,65],['cincinnati',31,63],['colorado',39,74],['houston',38,67],['iowa-state',31,69],['kansas',32,66],['kansas-state',34,75],['oklahoma-state',33,76],['tcu',36,74],['texas-tech',45,78],['utah',36,79],['west-virginia',31,68],['notre-dame',50,97],
];

/** Dollar values are stored as whole dollars everywhere in Career. */
export const PROGRAM_ECONOMICS: Readonly<Record<string, ProgramEconomics>> = Object.freeze(
  Object.fromEntries(rows.map(([id, budgetM, clout]) => [id, { basePersonnelBudget: budgetM * 1_000_000, clout }])),
);

