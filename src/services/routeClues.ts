// Pistas por rasgos de las paradas de planta de la ruta del alumno. No dicen el nombre:
// describen lo que se puede observar (hoja perenne, raíces aéreas…). Los mismos rasgos
// son los que luego pueden salir en el test final. Las especies que no están aquí usan
// una pista genérica, para que cualquier ruta del catálogo funcione.

export interface ClueObservation { question: string, options: string[], correctIndex: number }
export interface SpeciesClues {
  /** Fragmento del nombre científico (minúsculas) con el que se reconoce la especie. */
  key: string
  commonName: string
  clues: [string, string, string]
  traits: string[]
  fact: string
  observation: ClueObservation
}

export const SPECIES_CLUES: SpeciesClues[] = [
  {
    key: 'ficus microcarpa', commonName: 'laurel de Indias',
    clues: ['Árbol de raíces aéreas: del tronco y las ramas cuelgan raíces que llegan al suelo.', 'Sus hojas son pequeñas, ovaladas y brillantes, y no se caen en invierno.', 'Su copa es muy ancha y da una sombra muy espesa.'],
    traits: ['Raíces aéreas', 'Hoja perenne'],
    fact: 'Las raíces aéreas cuelgan de las ramas y, al llegar al suelo, se convierten en nuevos troncos.',
    observation: { question: '¿Qué tiene este árbol que lo hace especial?', options: ['Raíces que cuelgan del tronco', 'Hojas en forma de aguja', 'Flores rojas muy grandes'], correctIndex: 0 },
  },
  {
    key: 'jacaranda', commonName: 'jacaranda',
    clues: ['Árbol de hojas compuestas, finas como plumas, que se cubre de flores violetas en primavera.', 'Sus hojas están formadas por muchos folíolos pequeños.', 'En primavera el suelo bajo su copa se llena de flores violetas.'],
    traits: ['Flores violetas', 'Hoja compuesta'],
    fact: 'Florece en primavera y llena de violeta las calles de Valencia.',
    observation: { question: '¿De qué color son sus flores?', options: ['Violetas', 'Amarillas', 'Blancas'], correctIndex: 0 },
  },
  {
    key: 'phoenix', commonName: 'palmera',
    clues: ['Planta sin ramas con un penacho de hojas grandes en forma de pluma en lo alto del tronco.', 'Produce racimos de frutos comestibles.', 'Su tronco es rugoso, con las marcas de las hojas viejas.'],
    traits: ['Hoja en pluma', 'Frutos comestibles (dátiles)'],
    fact: 'La palmera datilera produce dátiles, un fruto comestible.',
    observation: { question: '¿Dónde están sus hojas?', options: ['En lo alto del tronco, en un penacho', 'Repartidas por todo el tronco', 'Solo en las ramas bajas'], correctIndex: 0 },
  },
  {
    key: 'washingtonia', commonName: 'washingtonia',
    clues: ['Palmera muy alta de hojas en forma de abanico.', 'Debajo de las hojas puede tener una falda de hojas secas colgando.', 'Su tronco es delgado y muy recto.'],
    traits: ['Hoja en abanico'],
    fact: 'Sus hojas en forma de abanico la distinguen de la palmera datilera.',
    observation: { question: '¿Qué forma tienen sus hojas?', options: ['De abanico', 'De pluma', 'De aguja'], correctIndex: 0 },
  },
  {
    key: 'pinus halepensis', commonName: 'pino carrasco',
    clues: ['Árbol de hojas en forma de aguja que no se caen en invierno.', 'Da piñas y tiene un olor a resina muy característico.', 'Es el pino más común de los montes valencianos.'],
    traits: ['Hoja en aguja', 'Hoja perenne', 'Piñas'],
    fact: 'Es una conífera: en vez de flores y frutos carnosos tiene piñas.',
    observation: { question: '¿Qué forma tienen sus hojas?', options: ['De aguja', 'De corazón', 'De abanico'], correctIndex: 0 },
  },
  {
    key: 'platanus', commonName: 'plátano de sombra',
    clues: ['Árbol de hoja caduca: sus hojas se vuelven amarillas en otoño y se caen.', 'Su corteza se desprende en placas y deja manchas claras.', 'Sus hojas son grandes, con forma de mano abierta.'],
    traits: ['Hoja caduca', 'Corteza que se desprende'],
    fact: 'Pierde las hojas en otoño: es un árbol de hoja caduca.',
    observation: { question: '¿Qué le pasa a su hoja en otoño?', options: ['Se vuelve amarilla y se cae', 'Se mantiene verde', 'Se vuelve roja y no se cae'], correctIndex: 0 },
  },
  {
    key: 'olea europaea', commonName: 'olivo',
    clues: ['Árbol de hojas alargadas, verdes por arriba y plateadas por debajo, que no se caen en invierno.', 'Su tronco es retorcido y muy viejo.', 'Da unos frutos pequeños de los que se saca aceite.'],
    traits: ['Hoja perenne', 'Hoja plateada por debajo', 'Aceitunas'],
    fact: 'De sus frutos, las aceitunas, se obtiene el aceite de oliva.',
    observation: { question: '¿Cómo es el envés de su hoja?', options: ['Plateado', 'Rojo', 'Peludo y marrón'], correctIndex: 0 },
  },
  {
    key: 'celtis australis', commonName: 'almez',
    clues: ['Árbol de hoja caduca con hojas puntiagudas y ásperas.', 'Da unos frutos pequeños y oscuros, como bolitas.', 'Su tronco es gris y liso.'],
    traits: ['Hoja caduca', 'Hoja áspera'],
    fact: 'Sus frutos pequeños y oscuros son comestibles.',
    observation: { question: '¿Cómo es la superficie de sus hojas?', options: ['Áspera', 'Cerosa y brillante', 'Con espinas'], correctIndex: 0 },
  },
  {
    key: 'citrus', commonName: 'naranjo',
    clues: ['Árbol de hoja perenne, con flores blancas muy olorosas.', 'Da frutos redondos y naranjas.', 'Es el árbol típico de los campos valencianos.'],
    traits: ['Hoja perenne', 'Flores blancas olorosas', 'Frutos cítricos'],
    fact: 'Sus flores se llaman azahar y huelen muchísimo en primavera.',
    observation: { question: '¿Cómo huelen sus flores?', options: ['Muy fuerte y dulce', 'A nada', 'A humo'], correctIndex: 0 },
  },
  {
    key: 'magnolia', commonName: 'magnolio',
    clues: ['Árbol de hojas grandes, duras y brillantes que no se caen en invierno.', 'El envés de la hoja es de color marrón, como de terciopelo.', 'Da flores blancas enormes.'],
    traits: ['Hoja perenne', 'Flor blanca grande'],
    fact: 'Sus flores son de las más grandes de los árboles de jardín.',
    observation: { question: '¿De qué color es el envés de su hoja?', options: ['Marrón', 'Violeta', 'Blanco'], correctIndex: 0 },
  },
  {
    key: 'tipuana', commonName: 'tipuana',
    clues: ['Árbol de flores amarillas y hojas compuestas.', 'Da frutos con forma de ala que giran al caer.', 'En verano su copa da mucha sombra.'],
    traits: ['Flores amarillas', 'Fruto con ala'],
    fact: 'Sus frutos con ala giran como una hélice al caer.',
    observation: { question: '¿Qué forma tienen sus frutos?', options: ['De ala', 'De bola', 'De corazón'], correctIndex: 0 },
  },
  {
    key: 'nerium', commonName: 'adelfa',
    clues: ['Arbusto de hojas largas y estrechas, siempre verdes, con flores rosas en verano.', 'Toda la planta es venenosa: ¡no se toca ni se come!', 'Se ve mucho en medianas de carreteras.'],
    traits: ['Hoja perenne', 'Planta venenosa', 'Flores rosas'],
    fact: 'Es venenosa: nunca se deben comer sus hojas ni sus flores.',
    observation: { question: '¿Qué hay que saber de esta planta?', options: ['Es venenosa', 'Es comestible', 'Da dátiles'], correctIndex: 0 },
  },
  {
    key: 'quercus ilex', commonName: 'encina',
    clues: ['Árbol de hoja perenne, dura y con espinas en el borde.', 'Da bellotas, el alimento de muchos animales.', 'Su copa es redonda y oscura.'],
    traits: ['Hoja perenne', 'Bellotas'],
    fact: 'Sus frutos, las bellotas, alimentan a jabalíes, ardillas y aves.',
    observation: { question: '¿Qué fruto da?', options: ['Bellotas', 'Naranjas', 'Piñas'], correctIndex: 0 },
  },
]

function normalize(value: string): string {
  return value.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[×x]\s+/g, ' ').replace(/\s+/g, ' ').trim()
}

/** Pistas de una especie por su nombre científico (o común); null si no hay pistas propias. */
export function cluesFor(...names: (string | null | undefined)[]): SpeciesClues | null {
  const texts = names.filter((name): name is string => typeof name === 'string' && name.trim() !== '').map(normalize)
  return SPECIES_CLUES.find((entry) => texts.some((text) => text.includes(entry.key))) ?? null
}

/** Dos nombres científicos son la misma especie si coinciden género y epíteto. */
export function sameSpecies(a: string, b: string): boolean {
  const first = (value: string) => normalize(value).split(' ').slice(0, 2).join(' ')
  return first(a) === first(b)
}

export function genericClues(position: number): Pick<SpeciesClues, 'clues' | 'traits' | 'fact' | 'observation'> {
  return {
    clues: [`Busca la planta de la parada ${position}: fíjate en dónde te marca el mapa.`, 'Observa sus hojas, su tronco y si tiene flores o frutos.', 'Compara lo que ves con lo que te cuenta tu profesor.'],
    traits: [],
    fact: 'Observar bien las hojas y el tronco ayuda a reconocer una planta.',
    observation: { question: 'Has llegado a la parada. ¿Estás viendo una planta?', options: ['Sí, la veo', 'No la encuentro', 'Solo veo un edificio'], correctIndex: 0 },
  }
}
