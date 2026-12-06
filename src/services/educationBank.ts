import { and, count, eq, inArray, isNull, sql } from 'drizzle-orm'
import { db } from '../db/index.js'
import { eduQuestions, species, speciesProfiles } from '../db/schema.js'
import type { Level } from './educationLevels.js'

// Banco de preguntas predefinidas del test final. Se crea solo la primera vez que un
// profesor abre la configuración del test (`ensureQuestionBank`), de forma idempotente por
// `template_key`: no hace falta una seed aparte. Mezcla preguntas escritas a mano y
// plantillas calculadas con las fichas de la base (familia botánica de cada especie).
// El profesor puede añadir las suyas encima (ver educationTest.ts).

interface Seed {
  key: string
  level: Level
  type: 'multiple' | 'true_false'
  prompt: string
  options: string[]
  correct: number
  explanation: string
}

const VF = ['Verdadero', 'Falso']

function vf(key: string, level: Level, prompt: string, truth: boolean, explanation: string): Seed {
  return { key, level, type: 'true_false', prompt, options: VF, correct: truth ? 0 : 1, explanation }
}

function mc(key: string, level: Level, prompt: string, options: string[], explanation: string): Seed {
  // La primera opción es la correcta; el orden final se baraja de forma estable por clave.
  const order = options.map((_, index) => index).sort((a, b) => hash(`${key}:${a}`) - hash(`${key}:${b}`))
  return { key, level, type: 'multiple', prompt, options: order.map((index) => options[index] as string), correct: order.indexOf(0), explanation }
}

function hash(text: string): number {
  let value = 2166136261
  for (let i = 0; i < text.length; i++) value = Math.imul(value ^ text.charCodeAt(i), 16777619)
  return value >>> 0
}

const WRITTEN: Seed[] = [
  // Básico: 1º–3º de Primaria
  mc('b1', 'basico', '¿Qué necesitan las plantas para crecer?', ['Agua, luz del sol y aire', 'Solo música', 'Solo caramelos', 'Nada, crecen solas'], 'Las plantas toman agua por la raíz, luz del sol por las hojas y aire.'),
  vf('b2', 'basico', 'Las hojas de la mayoría de los árboles son verdes.', true, 'Son verdes por la clorofila, que les ayuda a aprovechar la luz del sol.'),
  mc('b3', 'basico', '¿Qué parte de la planta está bajo tierra y la sujeta al suelo?', ['La raíz', 'La hoja', 'La flor', 'El fruto'], 'La raíz sujeta la planta y absorbe agua del suelo.'),
  vf('b4', 'basico', 'De una flor puede salir, con el tiempo, un fruto.', true, 'Cuando la flor se poliniza, se convierte en fruto y guarda las semillas.'),
  mc('b5', 'basico', '¿Qué fruto da el naranjo, tan típico de Valencia?', ['La naranja', 'La manzana', 'El plátano', 'La fresa'], 'El naranjo da naranjas y sus flores, los azahares, huelen muy bien.'),
  vf('b6', 'basico', 'Todos los árboles pierden todas sus hojas en otoño.', false, 'Solo los de hoja caduca. Los de hoja perenne, como el naranjo o el pino, siempre tienen hojas.'),
  vf('b7', 'basico', 'La palmera datilera da dátiles.', true, 'Los dátiles son el fruto de la palmera datilera, muy común en Valencia.'),
  mc('b8', 'basico', '¿Qué parte de un árbol nos da sombra?', ['La copa', 'La raíz', 'La semilla', 'El polen'], 'La copa, con sus ramas y hojas, tapa el sol y da sombra.'),
  mc('b9', 'basico', '¿Qué hay dentro de un fruto?', ['Semillas', 'Piedras', 'Agua del mar', 'Nada'], 'Las semillas son las que, plantadas, pueden dar una planta nueva.'),
  vf('b10', 'basico', 'Las plantas necesitan luz del sol para vivir.', true, 'Con la luz fabrican su alimento: es la fotosíntesis.'),
  // Medio: 4º–6º de Primaria y 1º–2º de ESO
  mc('m1', 'medio', '¿Qué gas absorben las plantas del aire para hacer la fotosíntesis?', ['Dióxido de carbono', 'Nitrógeno', 'Helio', 'Metano'], 'Toman dióxido de carbono (CO₂) y, con la luz, fabrican su alimento.'),
  mc('m2', 'medio', '¿Qué gas liberan las plantas al hacer la fotosíntesis?', ['Oxígeno', 'Dióxido de carbono', 'Hidrógeno', 'Humo'], 'Liberan oxígeno, el que respiramos.'),
  vf('m3', 'medio', 'Los pinos tienen flores con pétalos de colores muy vistosas.', false, 'Los pinos son coníferas: producen conos (piñas), no flores con pétalos.'),
  mc('m4', 'medio', '¿Qué es un árbol de hoja caduca?', ['El que pierde las hojas en una estación del año', 'El que nunca tiene hojas', 'El que tiene hojas de colores', 'El que solo vive en el agua'], 'Los caducifolios pierden las hojas en otoño o invierno y brotan de nuevo en primavera.'),
  vf('m5', 'medio', 'El naranjo es un árbol de hoja perenne.', true, 'Mantiene hojas verdes todo el año, aunque las va renovando poco a poco.'),
  mc('m6', 'medio', '¿De qué árbol se obtienen las aceitunas?', ['Del olivo', 'Del naranjo', 'Del pino', 'De la palmera'], 'El olivo (Olea europaea) es un árbol típico del Mediterráneo.'),
  mc('m7', 'medio', '¿Para qué sirven principalmente las flores de una planta?', ['Para reproducirse', 'Para absorber agua', 'Para dar sombra', 'Para sujetarse al suelo'], 'En la flor se forman las semillas y los frutos.'),
  mc('m8', 'medio', '¿Qué parte de la planta transporta el agua desde la raíz hasta las hojas?', ['El tallo', 'La flor', 'El fruto', 'La semilla'], 'Por el tallo (o el tronco) suben el agua y las sales minerales.'),
  vf('m9', 'medio', 'Las plantas también respiran.', true, 'Toman oxígeno y desprenden dióxido de carbono, como los animales, aunque de día predomina la fotosíntesis.'),
  vf('m10', 'medio', 'Las raíces absorben del suelo el agua y las sales minerales.', true, 'Por eso una planta sin agua en la tierra se marchita, aunque le dé el sol.'),
  // Avanzado: 3º–4º de ESO y Bachillerato
  mc('a1', 'avanzado', '¿Cuál es el nombre científico del olivo?', ['Olea europaea', 'Quercus ilex', 'Pinus halepensis', 'Citrus sinensis'], 'Olea europaea es el olivo; Quercus ilex, la encina; Pinus halepensis, el pino carrasco; Citrus sinensis, el naranjo dulce.'),
  vf('a2', 'avanzado', 'La fotosíntesis se realiza en los cloroplastos de las células vegetales.', true, 'Los cloroplastos contienen clorofila y son el orgánulo de la fotosíntesis.'),
  mc('a3', 'avanzado', '¿Qué pigmento capta la luz en la fotosíntesis?', ['La clorofila', 'La melanina', 'La hemoglobina', 'La queratina'], 'La clorofila absorbe sobre todo luz roja y azul y refleja la verde.'),
  vf('a4', 'avanzado', 'Las gimnospermas, como los pinos, producen frutos que protegen las semillas.', false, 'Sus semillas están «desnudas» (en las escamas de las piñas), sin fruto que las encierre.'),
  mc('a5', 'avanzado', '¿Qué transporta el xilema?', ['Agua y sales minerales desde la raíz', 'Azúcares desde las hojas', 'Polen entre flores', 'Oxígeno a las raíces'], 'El xilema conduce la savia bruta; el floema, la savia elaborada.'),
  mc('a6', 'avanzado', '¿Qué es una especie alóctona?', ['La introducida fuera de su zona de origen', 'La que vive solo en el agua', 'La que no tiene flores', 'La que está en peligro de extinción'], 'Las alóctonas llegan de otros lugares; las autóctonas son propias de la zona.'),
  mc('a7', 'avanzado', '¿Cómo se llama la pérdida de agua en forma de vapor por los estomas de las hojas?', ['Transpiración', 'Germinación', 'Polinización', 'Gutación'], 'La transpiración ayuda a subir el agua por la planta y a refrigerarla.'),
  vf('a8', 'avanzado', 'El floema transporta la savia elaborada, rica en azúcares.', true, 'Reparte por toda la planta lo que se fabrica en las hojas.'),
  mc('a9', 'avanzado', '¿Cuál es el nombre científico de la palmera datilera?', ['Phoenix dactylifera', 'Washingtonia robusta', 'Chamaerops humilis', 'Cocos nucifera'], 'Phoenix dactylifera es la palmera datilera; Chamaerops humilis es el palmito, la palmera autóctona.'),
  vf('a10', 'avanzado', 'Una planta de hoja perenne no renueva nunca sus hojas.', false, 'Las renueva de forma gradual a lo largo del año, por eso nunca queda sin hojas.'),
]

/** Mismas opciones de familia para cada pregunta calculada, sin repetir la correcta. */
function familyQuestions(rows: { speciesId: number; scientificName: string; family: string }[]): Seed[] {
  const families = [...new Set(rows.map((row) => row.family))]
  const out: Seed[] = []
  for (const row of rows) {
    const distractors = families.filter((family) => family !== row.family)
      .sort((a, b) => hash(`${row.speciesId}:${a}`) - hash(`${row.speciesId}:${b}`)).slice(0, 3)
    if (distractors.length < 2) continue
    const seed = mc(`familia:${row.speciesId}`, 'avanzado', `¿A qué familia botánica pertenece ${row.scientificName}?`, [row.family, ...distractors], `${row.scientificName} pertenece a la familia ${row.family}.`)
    out.push(seed)
  }
  return out
}

/** Crea el banco predefinido si aún no existe. Idempotente: no duplica ni sobrescribe. */
export async function ensureQuestionBank(): Promise<void> {
  const [{ total }] = await db.select({ total: count() }).from(eduQuestions).where(and(isNull(eduQuestions.teacherId), sql`${eduQuestions.templateKey} is not null`)) as [{ total: number }]
  if (total > 0) return
  const profiles = await db.select({ speciesId: speciesProfiles.speciesId, scientificName: species.scientificName, family: speciesProfiles.family })
    .from(speciesProfiles).innerJoin(species, eq(species.id, speciesProfiles.speciesId))
    .where(and(eq(speciesProfiles.language, 'es'), sql`${speciesProfiles.family} is not null and length(trim(${speciesProfiles.family})) > 0`))
    .orderBy(speciesProfiles.speciesId)
  const withFamily = profiles.filter((row): row is typeof row & { family: string } => row.family !== null).slice(0, 12)
  const seeds = [...WRITTEN, ...familyQuestions(withFamily)]
  await db.insert(eduQuestions).values(seeds.map((seed) => ({
    type: seed.type, level: seed.level, prompt: seed.prompt, options: seed.options,
    correctIndex: seed.correct, explanation: seed.explanation, templateKey: seed.key,
  }))).onConflictDoNothing({ target: eduQuestions.templateKey })
}

export const questionColumns = {
  id: eduQuestions.id,
  type: eduQuestions.type,
  level: eduQuestions.level,
  prompt: eduQuestions.prompt,
  options: eduQuestions.options,
  correctIndex: eduQuestions.correctIndex,
  explanation: eduQuestions.explanation,
  teacherId: eduQuestions.teacherId,
  classId: eduQuestions.classId,
}

export async function questionsById(ids: number[]) {
  if (ids.length === 0) return []
  return db.select(questionColumns).from(eduQuestions).where(inArray(eduQuestions.id, ids))
}
