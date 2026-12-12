// THE NAMES (7 Oct, the owner: "I saw two Rashad Carters at Notre Dame - we need to add more names to the pool"): it was
// 24 first names and 22 last names, 528 people for 7,000 players, and nothing kept two of them off one roster. Now about
// 200 x 300 (60,000 people); a class has no two alike, and a player who joins a roster where his name is taken gets
// another last name (uniqueName).
import type { Rng } from './shared/rng';
import { pick } from './rng';

export const FIRST_NAMES = [
  'Aaron', 'Abram', 'Adrian', 'Aiden', 'Alec', 'Alonzo', 'Alton', 'Amari', 'Andre', 'Angelo', 'Antoine', 'Anthony', 'Armand', 'Asher', 'Austin', 'Avery',
  'Beau', 'Beckett', 'Bennett', 'Blake', 'Bo', 'Boden', 'Brady', 'Brandon', 'Brennan', 'Brock', 'Brody', 'Bryce', 'Bryson', 'Byron', 'Caden', 'Cade',
  'Caleb', 'Calvin', 'Camden', 'Cameron', 'Carson', 'Carter', 'Cedric', 'Chance', 'Chase', 'Christian', 'Clay', 'Cody', 'Colby', 'Cole', 'Colton', 'Connor',
  'Cooper', 'Corey', 'Cortez', 'Curtis', 'Cyrus', 'Dakota', 'Dallas', 'Damian', 'Damon', 'Dante', 'Darius', 'Darnell', 'Davion', 'Dawson', 'Deacon', 'Dean',
  'Demarcus', 'Deandre', 'Derek', 'Derrick', 'Desmond', 'Devin', 'Devon', 'Dexter', 'Diego', 'Dominic', 'Donovan', 'Drew', 'Dylan', 'Easton', 'Eddie', 'Edison',
  'Eli', 'Elijah', 'Emmett', 'Eric', 'Ethan', 'Evan', 'Ezra', 'Felix', 'Finn', 'Gabriel', 'Garrett', 'Gavin', 'Gerald', 'Grady', 'Graham', 'Grant',
  'Grayson', 'Griffin', 'Hayden', 'Hayes', 'Hector', 'Holden', 'Hudson', 'Hunter', 'Ian', 'Isaac', 'Isaiah', 'Jabari', 'Jace', 'Jackson', 'Jacob', 'Jaden',
  'Jalen', 'Jamal', 'Jameson', 'Jamir', 'Jaxon', 'Jayden', 'Jaylen', 'Jermaine', 'Jerome', 'Jesse', 'Joel', 'Jonah', 'Jordan', 'Josiah', 'Julian', 'Justin',
  'Kade', 'Kai', 'Kaleb', 'Kameron', 'Keaton', 'Keegan', 'Kendall', 'Kendrick', 'Kenny', 'Kevin', 'Keyshawn', 'Khalil', 'Kingston', 'Kobe', 'Kyle', 'Kyler',
  'Lamar', 'Landon', 'Lane', 'Larry', 'Lawson', 'Leon', 'Levi', 'Logan', 'Luca', 'Lucas', 'Luke', 'Malachi', 'Malcolm', 'Malik', 'Marcus', 'Mario',
  'Marquise', 'Mason', 'Mateo', 'Maurice', 'Max', 'Micah', 'Miles', 'Mitchell', 'Myles', 'Nate', 'Nehemiah', 'Nico', 'Nolan', 'Omar', 'Owen', 'Parker',
  'Paxton', 'Peyton', 'Preston', 'Quentin', 'Quincy', 'Quinn', 'Ramon', 'Rashad', 'Reggie', 'Reid', 'Rhys', 'Ricky', 'Riley', 'Rocco', 'Roman', 'Ronan',
  'Ryder', 'Ryan', 'Samson', 'Santiago', 'Sawyer', 'Sean', 'Seth', 'Shane', 'Silas', 'Simon', 'Solomon', 'Spencer', 'Sterling', 'Tanner', 'Tate', 'Terrell',
  'Theo', 'Tobias', 'Tony', 'Travis', 'Trent', 'Trevor', 'Tristan', 'Troy', 'Ty', 'Tyler', 'Tyrell', 'Tyson', 'Victor', 'Vincent', 'Wade', 'Walker',
  'Warren', 'Wesley', 'Will', 'Wyatt', 'Xavier', 'Zach', 'Zaire', 'Zane', 'Zion',
];
export const LAST_NAMES = [
  'Abbott', 'Acosta', 'Adams', 'Aldridge', 'Allen', 'Alston', 'Anderson', 'Armstrong', 'Arnold', 'Atkins', 'Avery', 'Bailey', 'Baker', 'Baldwin', 'Banks', 'Barber',
  'Barnes', 'Barrett', 'Barton', 'Bates', 'Battle', 'Beasley', 'Bell', 'Bennett', 'Benson', 'Bishop', 'Black', 'Blackwell', 'Blair', 'Bolden', 'Booker', 'Bowen',
  'Boyd', 'Bradley', 'Brewer', 'Briggs', 'Brooks', 'Brown', 'Bryant', 'Buchanan', 'Burke', 'Burns', 'Butler', 'Byrd', 'Caldwell', 'Calhoun', 'Campbell', 'Cannon',
  'Carr', 'Carroll', 'Carter', 'Castillo', 'Chambers', 'Chandler', 'Chapman', 'Clark', 'Clayton', 'Cobb', 'Coleman', 'Collins', 'Conley', 'Cook', 'Cooper', 'Cox',
  'Crawford', 'Crosby', 'Cross', 'Cunningham', 'Curry', 'Dalton', 'Daniels', 'Davenport', 'Davidson', 'Davis', 'Dawson', 'Dean', 'Dixon', 'Dorsey', 'Douglas', 'Drake',
  'Dudley', 'Duncan', 'Dunn', 'Durham', 'Edwards', 'Ellington', 'Elliott', 'Ellis', 'Emerson', 'Evans', 'Farmer', 'Ferguson', 'Fields', 'Fisher', 'Fleming', 'Fletcher',
  'Flowers', 'Ford', 'Foster', 'Fowler', 'Franklin', 'Freeman', 'Fuller', 'Gaines', 'Gallagher', 'Garner', 'Garrett', 'Gentry', 'Gibbs', 'Gibson', 'Gilbert', 'Gilmore',
  'Glover', 'Goodwin', 'Gordon', 'Graham', 'Grant', 'Graves', 'Gray', 'Green', 'Griffin', 'Hairston', 'Hale', 'Hall', 'Hamilton', 'Hampton', 'Hardy', 'Harmon',
  'Harper', 'Harris', 'Hart', 'Harvey', 'Hawkins', 'Hayes', 'Henderson', 'Henry', 'Hicks', 'Hill', 'Hines', 'Hobbs', 'Holland', 'Holloway', 'Holmes', 'Hopkins',
  'Horton', 'Houston', 'Howard', 'Hubbard', 'Hughes', 'Hunt', 'Hunter', 'Ingram', 'Irving', 'Jackson', 'James', 'Jefferson', 'Jenkins', 'Jennings', 'Johnson', 'Jones',
  'Jordan', 'Kelley', 'Kennedy', 'Kimble', 'King', 'Knight', 'Knox', 'Lamb', 'Lane', 'Lawrence', 'Lawson', 'Lee', 'Lewis', 'Little', 'Lockett', 'Logan',
  'Long', 'Lowe', 'Lucas', 'Lyons', 'Mack', 'Maddox', 'Malone', 'Mann', 'Marsh', 'Marshall', 'Martin', 'Mason', 'Mathis', 'Maxwell', 'Mayfield', 'McCall',
  'McCoy', 'McDaniel', 'McGee', 'McKenzie', 'Meadows', 'Mercer', 'Miles', 'Miller', 'Mills', 'Mitchell', 'Monroe', 'Moore', 'Morgan', 'Morris', 'Morrison', 'Moss',
  'Murphy', 'Murray', 'Nash', 'Neal', 'Nelson', 'Newton', 'Nichols', 'Norris', 'Oliver', 'Owens', 'Page', 'Palmer', 'Parker', 'Parks', 'Patterson', 'Payne',
  'Pearson', 'Perkins', 'Perry', 'Peters', 'Phillips', 'Pierce', 'Porter', 'Powell', 'Pratt', 'Preston', 'Price', 'Pruitt', 'Quinn', 'Ramsey', 'Randall', 'Ray',
  'Reed', 'Reese', 'Reeves', 'Reid', 'Reynolds', 'Rhodes', 'Rice', 'Richards', 'Riley', 'Rivers', 'Roberts', 'Robinson', 'Rogers', 'Ross', 'Russell', 'Sanders',
  'Saunders', 'Scott', 'Sellers', 'Shannon', 'Sharp', 'Shaw', 'Shelton', 'Sims', 'Simmons', 'Sloan', 'Smith', 'Snyder', 'Spencer', 'Stanley', 'Steele', 'Stephens',
  'Stewart', 'Stokes', 'Stone', 'Strickland', 'Sullivan', 'Sutton', 'Tate', 'Taylor', 'Terry', 'Thomas', 'Thompson', 'Thornton', 'Tolliver', 'Townsend', 'Tucker', 'Turner',
  'Underwood', 'Vance', 'Vaughn', 'Wade', 'Walker', 'Wallace', 'Walls', 'Walton', 'Ward', 'Warren', 'Washington', 'Watkins', 'Watson', 'Webb', 'Webster', 'Wells',
  'West', 'Wheeler', 'Whitaker', 'White', 'Whitfield', 'Wiggins', 'Wilcox', 'Wilkins', 'Williams', 'Willis', 'Wilson', 'Winters', 'Wise', 'Wood', 'Woods', 'Wright',
  'Yancey', 'Young',
];
export const randomFullName = (rng: Rng): string => `${pick(rng, FIRST_NAMES)} ${pick(rng, LAST_NAMES)}`;
/** A name not in `taken`: the same first name with another last name (then another first name), from `rng`. */
export function uniqueName(taken: ReadonlySet<string>, name: string, rng: Rng): string {
  if (!taken.has(name)) return name;
  const first = name.split(' ')[0] ?? pick(rng, FIRST_NAMES);
  for (let k = 0; k < 40; k++) { const n = `${k < 20 ? first : pick(rng, FIRST_NAMES)} ${pick(rng, LAST_NAMES)}`; if (!taken.has(n)) return n; }
  return `${name} ${pick(rng, LAST_NAMES)}`;
}
