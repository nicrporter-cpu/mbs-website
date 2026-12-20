// The values the Join, event and contact dropdowns can send, in both site
// languages. Copied from ../../../screens/data.js (MBS_CONTENT.en / .de):
// universities, join.levels, join.languages, join.studyPrograms,
// join.studyProgramOther and contact.roles. test/options.test.js checks that
// the two stay identical, so a change to data.js fails the tests until this
// file is updated too.

export const UNIVERSITIES = [
  'Ludwig-Maximilians-Universität (LMU)',
  'Technische Universität München (TUM)',
  'Hochschule München (HM)',
  'Hochschule Fresenius',
  'Munich Business School',
  'International School of Management (ISM)',
  'IESE Business School München',
  'IU Internationale Hochschule',
  'Hochschule Macromedia',
  'Universität der Bundeswehr München',
  'Other university in Munich',
  'Andere Hochschule in München'
];

export const LEVELS = [
  'Bachelor', 'Master', 'MBA', 'Doctorate / PhD', 'Exchange semester', 'Leave of absence semester', 'Other',
  'Promotion', 'Auslandssemester', 'Urlaubssemester', 'Sonstiges'
];

export const LANGUAGES = [
  'German', 'English', 'Either / no preference',
  'Deutsch', 'Englisch', 'Beide / keine Präferenz'
];

export const STUDY_PROGRAMS = [
  // en
  'Business Administration (BWL)', 'International Business', 'Business Informatics',
  'Industrial Engineering & Management', 'Economics (VWL)', 'Business Law', 'Finance & Accounting',
  'Business Psychology', 'Management', 'Marketing',
  'Engineering', 'Computer Science', 'Mathematics & Statistics', 'Natural Sciences', 'Law',
  'Medicine & Health', 'Social Sciences & Psychology', 'Humanities & Languages', 'Architecture & Design',
  'Other degree programme',
  // de (names that are the same in both languages are listed once, above)
  'Betriebswirtschaftslehre (BWL)', 'Wirtschaftsinformatik', 'Wirtschaftsingenieurwesen',
  'Volkswirtschaftslehre (VWL)', 'Wirtschaftsrecht', 'Wirtschaftspsychologie',
  'Ingenieurwesen', 'Informatik', 'Mathematik & Statistik', 'Naturwissenschaften',
  'Rechtswissenschaften (Jura)', 'Medizin & Gesundheit', 'Sozialwissenschaften & Psychologie',
  'Geistes- & Sprachwissenschaften', 'Architektur & Design',
  'Anderer Studiengang'
];

// screens/RegisterScreen.jsx: 1 to 12, "13+" and "n/a".
export const SEMESTERS = [...Array.from({ length: 12 }, (_, i) => String(i + 1)), '13+', 'n/a'];

export const CONTACT_ROLES = ['student', 'company', 'founder', 'other'];
