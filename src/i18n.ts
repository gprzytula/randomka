export type Lang = 'pl' | 'en';

const LANG_KEY = 'randomka.lang';

function detectLang(): Lang {
  try {
    const v = localStorage.getItem(LANG_KEY);
    if (v === 'pl' || v === 'en') return v;
  } catch {
    /* storage unavailable */
  }
  return 'pl';
}

export const lang: Lang = detectLang();
export const locale = lang === 'pl' ? 'pl-PL' : 'en-GB';

/** Persist the language and reload so every string is re-read. */
export function setLang(l: Lang) {
  try {
    localStorage.setItem(LANG_KEY, l);
  } catch {
    /* ignore */
  }
  location.reload();
}

/** Polish plural: 1 → one, 2–4 (except 12–14) → few, otherwise many. */
export function plural(n: number, one: string, few: string, many: string): string {
  const a = Math.abs(n);
  if (a === 1) return one;
  const m10 = a % 10;
  const m100 = a % 100;
  if (m10 >= 2 && m10 <= 4 && !(m100 >= 12 && m100 <= 14)) return few;
  return many;
}

export function formatDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  return isNaN(d.getTime()) ? iso : d.toLocaleDateString(locale);
}

export const pl = {
  appName: 'randomka',
  tabs: { map: 'Mapa', list: 'Lista', random: 'Losuj', add: 'Dodaj' },
  search: 'Szukaj miejsc…',
  filters: 'Filtry',
  nearMe: '📍 Blisko mnie',
  nearMeOn: '📍 Zlokalizowano',
  locating: 'Szukam lokalizacji…',
  locationDenied: 'Lokalizacja niedostępna',
  settings: 'Ustawienia',
  readOnlyHint: 'Połącz z GitHubem w Ustawieniach, aby edytować',
  loading: 'Wczytuję miejsca…',
  loadFailed: 'Nie udało się wczytać miejsc',
  retry: 'Spróbuj ponownie',
  noResults: 'Żadne miejsce nie pasuje do filtrów',
  clearFilters: 'Wyczyść filtry',
  places: (n: number) => `${n} ${plural(n, 'miejsce', 'miejsca', 'miejsc')}`,
  aria: {
    back: 'Wstecz',
    mainNav: 'Główna nawigacja',
    starsOf: (n: number) => `${n} z 5`,
    stars: (n: number) => `${n} z 5 gwiazdek`,
    removeTag: (tg: string) => `Usuń tag ${tg}`,
  },
  filterPanel: {
    categories: 'Kategorie',
    tags: 'Tagi',
    status: 'Status',
    price: 'Cena',
    district: 'Dzielnica',
    allDistricts: 'Wszystkie dzielnice',
    sort: 'Sortuj wg',
    reset: 'Resetuj',
    done: 'Pokaż wyniki',
  },
  price: {
    label: 'Cena',
    levels: ['Tanio', 'Średnio', 'Drogo', 'Bardzo drogo'],
    hints: ['< 40 zł', '40–80 zł', '80–150 zł', '150+ zł'],
    any: 'Każda cena',
  },
  sort: {
    distance: 'Odległość',
    rating: 'Ocena',
    name: 'Nazwa',
    recent: 'Ostatnio dodane',
    lastVisited: 'Ostatnio odwiedzone',
  },
  status: { want: 'Do odwiedzenia', visited: 'Odwiedzone', favorite: 'Ulubione', nope: 'Nie, dzięki' },
  random: {
    title: 'Gdzie dziś?',
    subtitle: 'Niech los zdecyduje, dokąd teraz.',
    surprise: 'Zaskocz mnie!',
    reroll: 'Losuj jeszcze raz',
    dateCombo: 'Randka combo (jedzenie + atrakcja w pobliżu)',
    none: 'Nie ma z czego losować. Poluzuj filtry.',
    noCombo: 'Brak pary jedzenie + atrakcja w promieniu 1,5 km. Poluzuj filtry.',
    exhausted: 'Wszystko już było. Losujemy od nowa.',
    all: 'Wszystko',
    what: 'Co losujemy?',
    pool: (n: number) => `W puli: ${n} ${plural(n, 'miejsce', 'miejsca', 'miejsc')}`,
    otherFilters: 'Aktywne też filtry z listy',
    clearOther: 'Wyczyść',
    modes: 'Tryby',
    editModes: 'Edytuj',
    doneModes: 'Gotowe',
    saveMode: '＋ Zapisz jako tryb',
    modeName: 'Nazwa trybu',
    save: 'Zapisz',
    cancel: 'Anuluj',
    deleteMode: (n: string) => `Usuń tryb ${n}`,
    modeDefault: 'Tryb',
    plus: '+',
    open: 'Szczegóły',
  },
  place: {
    drive: 'Dojazd',
    walk: 'Pieszo',
    transit: 'Komunikacją',
    openMaps: 'Otwórz w Mapach',
    rating: 'Ocena',
    notes: 'Notatki',
    notesPlaceholder: 'Dodaj notatkę…',
    tags: 'Tagi',
    addTag: 'Dodaj tag…',
    visitedToday: '✅ Odwiedzone dziś',
    visits: 'Wizyty',
    noVisits: 'Jeszcze bez wizyt',
    delete: 'Usuń',
    confirmDelete: (n: string) => `Usunąć „${n}”?`,
    notFound: 'Nie znaleziono miejsca',
    close: 'Zamknij',
    away: (km: string) => `${km} stąd`,
  },
  add: {
    title: 'Dodaj miejsce',
    name: 'Nazwa',
    category: 'Kategoria',
    tags: 'Tagi',
    location: 'Lokalizacja',
    searching: 'Szukam w Warszawie…',
    noCandidates: 'Brak wyników w Warszawie. Spróbuj innego zapytania albo wskaż punkt na mapie.',
    searchPlaceholder: 'Adres lub nazwa miejsca',
    pickOnMap: '📍 Wskaż na mapie',
    pickHint: 'Stuknij w mapę, aby ustawić lokalizację',
    googleLink: 'Link z Map Google',
    save: 'Zapisz miejsce',
    saving: 'Zapisuję…',
    needName: 'Podaj nazwę',
    needLocation: 'Wybierz lokalizację',
    outsideWarsaw: 'Ten punkt jest poza obszarem Warszawy',
    duplicate: (n: string) => `Wygląda na duplikat miejsca „${n}”.`,
    saveAnyway: 'Zapisz mimo to',
    selected: 'Wybrana lokalizacja',
    fromShare: 'Uzupełniono z udostępnionego linku',
    coordsFromLink: 'Współrzędne odczytane z linku',
  },
  settings_: {
    title: 'Ustawienia',
    language: 'Język / Language',
    github: 'Połączenie z GitHubem',
    owner: 'Właściciel',
    repo: 'Repozytorium',
    branch: 'Gałąź',
    token: 'Token szczegółowy (fine-grained)',
    tokenHelp: 'Wymaga uprawnienia Contents: odczyt i zapis, tylko dla tego repozytorium. Zapisany wyłącznie na tym urządzeniu.',
    createToken: 'Utwórz token na GitHubie',
    test: 'Testuj i zapisz',
    testing: 'Testuję…',
    connected: (login: string) => `Połączono jako ${login}`,
    invalidToken: 'Nieprawidłowy token',
    disconnect: 'Rozłącz',
    categories: 'Kategorie',
    addCategory: 'Dodaj kategorię',
    deleteBlocked: 'Używana przez miejsca',
    data: 'Dane',
    export: 'Eksportuj JSON',
    reload: 'Wczytaj dane ponownie',
    version: 'Wersja aplikacji',
    newCategoryName: 'Nowa kategoria',
  },
  toast: {
    saved: 'Zapisano',
    failed: 'Nie udało się zapisać, zmiana cofnięta',
    reloaded: 'Dane wczytane ponownie',
    added: 'Dodano miejsce',
    deleted: 'Usunięto miejsce',
    visited: 'Oznaczono jako odwiedzone',
  },
};

export type Dict = typeof pl;

export const en: Dict = {
  appName: 'randomka',
  tabs: { map: 'Map', list: 'List', random: 'Random', add: 'Add' },
  search: 'Search places…',
  filters: 'Filters',
  nearMe: '📍 Near me',
  nearMeOn: '📍 Located',
  locating: 'Locating…',
  locationDenied: 'Location unavailable',
  settings: 'Settings',
  readOnlyHint: 'Connect GitHub in Settings to edit',
  loading: 'Loading places…',
  loadFailed: 'Could not load places',
  retry: 'Retry',
  noResults: 'No places match these filters',
  clearFilters: 'Clear filters',
  places: (n: number) => `${n} place${n === 1 ? '' : 's'}`,
  aria: {
    back: 'Back',
    mainNav: 'Main',
    starsOf: (n: number) => `${n} of 5`,
    stars: (n: number) => `${n} of 5 stars`,
    removeTag: (tg: string) => `Remove tag ${tg}`,
  },
  filterPanel: {
    categories: 'Categories',
    tags: 'Tags',
    status: 'Status',
    price: 'Price',
    district: 'District',
    allDistricts: 'All districts',
    sort: 'Sort by',
    reset: 'Reset',
    done: 'Show results',
  },
  price: {
    label: 'Price',
    levels: ['Cheap', 'Mid-range', 'Pricey', 'Very pricey'],
    hints: ['< 40 zł', '40–80 zł', '80–150 zł', '150+ zł'],
    any: 'Any price',
  },
  sort: {
    distance: 'Distance',
    rating: 'Rating',
    name: 'Name',
    recent: 'Recently added',
    lastVisited: 'Last visited',
  },
  status: { want: 'Want to go', visited: 'Visited', favorite: 'Favorite', nope: 'Nope' },
  random: {
    title: 'Feeling lucky?',
    subtitle: 'Let fate choose where to go next.',
    surprise: 'Surprise me',
    reroll: 'Reroll',
    dateCombo: 'Date combo (food + activity nearby)',
    none: 'Nothing to pick from. Loosen your filters.',
    noCombo: 'No food + activity pair within 1.5 km. Try loosening filters.',
    exhausted: 'You have seen everything. Starting over.',
    all: 'Everything',
    what: 'What are we drawing from?',
    pool: (n: number) => `In the pool: ${n} place${n === 1 ? '' : 's'}`,
    otherFilters: 'List filters are active too',
    clearOther: 'Clear',
    modes: 'Modes',
    editModes: 'Edit',
    doneModes: 'Done',
    saveMode: '＋ Save as mode',
    modeName: 'Mode name',
    save: 'Save',
    cancel: 'Cancel',
    deleteMode: (n: string) => `Delete mode ${n}`,
    modeDefault: 'Mode',
    plus: '+',
    open: 'Details',
  },
  place: {
    drive: 'Drive',
    walk: 'Walk',
    transit: 'Transit',
    openMaps: 'Open in Maps',
    rating: 'Rating',
    notes: 'Notes',
    notesPlaceholder: 'Add a note…',
    tags: 'Tags',
    addTag: 'Add tag…',
    visitedToday: '✅ Visited today',
    visits: 'Visits',
    noVisits: 'No visits yet',
    delete: 'Delete',
    confirmDelete: (n: string) => `Delete "${n}"?`,
    notFound: 'Place not found',
    close: 'Close',
    away: (km: string) => `${km} away`,
  },
  add: {
    title: 'Add place',
    name: 'Name',
    category: 'Category',
    tags: 'Tags',
    location: 'Location',
    searching: 'Searching Warsaw…',
    noCandidates: 'No matches in Warsaw. Try another query or pick on the map.',
    searchPlaceholder: 'Address or place name',
    pickOnMap: '📍 Pick on map',
    pickHint: 'Tap the map to set the location',
    googleLink: 'Google Maps link',
    save: 'Save place',
    saving: 'Saving…',
    needName: 'Enter a name',
    needLocation: 'Choose a location',
    outsideWarsaw: 'That point is outside the Warsaw area',
    duplicate: (n: string) => `Looks like a duplicate of "${n}".`,
    saveAnyway: 'Save anyway',
    selected: 'Selected location',
    fromShare: 'Prefilled from shared link',
    coordsFromLink: 'Coordinates read from the link',
  },
  settings_: {
    title: 'Settings',
    language: 'Język / Language',
    github: 'GitHub connection',
    owner: 'Owner',
    repo: 'Repository',
    branch: 'Branch',
    token: 'Fine-grained token',
    tokenHelp: 'Needs Contents: read & write on this repository only. Stored only on this device.',
    createToken: 'Create a token on GitHub',
    test: 'Test & save',
    testing: 'Testing…',
    connected: (login: string) => `Connected as ${login}`,
    invalidToken: 'Invalid token',
    disconnect: 'Disconnect',
    categories: 'Categories',
    addCategory: 'Add category',
    deleteBlocked: 'In use by places',
    data: 'Data',
    export: 'Export JSON',
    reload: 'Reload data',
    version: 'App version',
    newCategoryName: 'New category',
  },
  toast: {
    saved: 'Saved',
    failed: 'Save failed, change reverted',
    reloaded: 'Data reloaded',
    added: 'Place added',
    deleted: 'Place deleted',
    visited: 'Marked as visited',
  },
};

export const t: Dict = lang === 'pl' ? pl : en;
