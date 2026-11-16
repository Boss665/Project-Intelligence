/**
 * Primary syllabus summary, from the MOE documents in Syllabus/Primary:
 *   - Mathematics Syllabus P1–P6 (2021 cohort, updated Oct 2025) and PSLE Maths 0008 (from 2026)
 *   - Science Teaching & Learning Syllabus P3–P6 (2023 cohort, updated Jan 2026) and PSLE Science 0009 (from 2026)
 *   - English Language Syllabus Primary (2020 cohort) and PSLE English 0001 (from 2025)
 *
 * Only the line for the student's own level and subject is sent to the AI,
 * so each message stays short. The exam formats and teaching methods from the
 * same documents live in the primary prompt blocks in ./prompts.ts.
 */
import type { Stream } from "./types";

type Topics = Record<string, string>;

const MATHS: Topics = {
  "Primary 1":
    "Numbers to 100 (place value, compare, order, patterns, ordinals); add/subtract within 100 incl. mental sums; multiply within 40, divide within 20; money (cents to $1, dollars to $100); length in cm; time to 5 min, am/pm; 2D shapes (rectangle, square, triangle, circle, half/quarter circle); picture graphs.",
  "Primary 2":
    "Numbers to 1000, odd/even; add/subtract up to 3 digits; times tables 2, 3, 4, 5, 10 and ÷; fractions of a whole, compare unit/like fractions, add/subtract like fractions (denominators ≤ 12); money in decimal notation; m, kg, g, ℓ; time to the minute, h and min; 2D patterns; 3D shapes (cube, cuboid, cone, cylinder, sphere); picture graphs with scales.",
  "Primary 3":
    "Numbers to 10 000; add/subtract up to 4 digits; times tables 6–9, division with remainder, ×/÷ up to 3 digits by 1 digit; equivalent fractions, simplest form, add/subtract related fractions; money add/subtract; km, ml, compound units and conversion; seconds, start/end time and duration, 24-hour clock; area and perimeter (rectangle, square, rectilinear figures); angles vs right angle; perpendicular and parallel lines; bar graphs.",
  "Primary 4":
    "Numbers to 100 000, rounding, ≈; factors and multiples; × up to 4 digits by 1 digit and 3 digits by 2 digits, ÷ up to 4 digits by 1 digit; mixed numbers and improper fractions, fraction of a set, add/subtract unlike fractions; decimals to 3 d.p. (compare, round, convert to/from fractions, +, −, × and ÷ by 1 digit); area/perimeter of composite rectangles and squares, finding a missing side; measuring/drawing angles in degrees; rectangle and square properties; line symmetry; nets of 3D solids; tables, line graphs, pie charts.",
  "Primary 5":
    "Numbers to 10 million; ×/÷ by 10, 100, 1000; order of operations and brackets; fraction as division, add/subtract mixed numbers, multiply fractions; decimals ×/÷ by 10, 100, 1000, unit conversion in decimals; percentage (part of whole, discount, GST, annual interest); rate; area of triangle and composite figures; volume of cube/cuboid, liquid in a tank, ℓ/ml and cm³; angles on a straight line, at a point, vertically opposite; isosceles, equilateral and right-angled triangles, angle sum; parallelogram, rhombus, trapezium.",
  "Primary 6":
    "Divide fractions (by whole numbers and by proper fractions); percentage (find the whole, increase/decrease); ratio (a:b, a:b:c, equivalent, simplest form, dividing in a ratio, link to fractions); algebra (letters for unknowns, simplify and evaluate linear expressions, simple linear equations); circles (area, circumference, semicircle, quarter circle, composite figures); volume (missing dimension, edge from volume, height from base area, √ and ∛); unknown angles in composite figures; average.",
};

/** Foundation Mathematics replaces the Standard content at P5 and P6. */
const MATHS_FOUNDATION: Topics = {
  "Primary 5":
    "FOUNDATION: numbers to 10 million, four operations, factors and multiples; fraction concepts, equivalent fractions, mixed numbers and improper fractions, fraction operations; decimals to 3 d.p. and operations; rate; time; area and perimeter; volume of cube/cuboid; perpendicular and parallel lines; angles; rectangle and square; tables, bar graphs and line graphs.",
  "Primary 6":
    "FOUNDATION: fraction and division, fraction operations; ×/÷ of decimals; percentage; area of triangle; volume of cube/cuboid; rectangle, square and triangle; pie charts; average.",
};

const SCIENCE: Topics = {
  "Primary 1": "Science starts at P3. Use simple everyday observation only.",
  "Primary 2": "Science starts at P3. Use simple everyday observation only.",
  "Primary 3":
    "Diversity: living things (characteristics, classification) and materials (properties and uses). Cycles: life cycles of plants and animals. Interactions: magnets.",
  "Primary 4":
    "Systems: plant parts and functions; human digestive system. Cycles: matter (solid, liquid, gas; mass and volume). Energy: light (sources, shadows, reflection) and heat (temperature, conductors/insulators, expansion and contraction).",
  "Primary 5":
    "Cycles: reproduction in plants and animals; water (changes of state, evaporation, condensation, water cycle). Systems: plant and human respiratory and circulatory (transport) systems; electrical systems (circuits, conductors, series and parallel).",
  "Primary 6":
    "Energy: photosynthesis; energy conversion. Interactions: forces (friction, gravity, elastic spring force); interactions within the environment (food chains and webs, adaptations, habitats, human impact).",
};

/** Foundation Science covers the same themes at P5–P6, minus a few topics. */
const SCIENCE_FOUNDATION_NOTE: Topics = {
  "Primary 6": " FOUNDATION: leave out energy conversion and elastic spring force.",
};

const ENGLISH: Topics = {
  "Primary 1":
    "Lower primary: phonemic awareness and phonics, reading fluency, handwriting and spelling, word/phrase/sentence grammar, vocabulary, show-and-tell. Texts that recount, entertain, instruct and respond.",
  "Primary 2":
    "Lower primary: phonics and reading fluency, spelling, sentence grammar, vocabulary building, speaking clearly. Texts that recount, entertain, instruct and respond.",
  "Primary 3":
    "Middle primary: close reading (literal and inferential), grammar and vocabulary in context, editing, planning and writing recounts, narratives and descriptions; listening for main ideas; reading aloud.",
  "Primary 4":
    "Middle primary: inference, visual texts, grammar and vocabulary cloze, synthesis, writing narratives and simple functional texts (letters, emails); conversation on a picture.",
  "Primary 5":
    "Upper primary (PSLE build-up): all Paper 2 item types, comprehension at literal, inferential and evaluative levels, situational and continuous writing, oral reading aloud and stimulus-based conversation. Texts that explain, evaluate, argue and persuade.",
  "Primary 6":
    "PSLE year: Paper 1 Writing (situational 14m; continuous ≥150 words from 3 pictures 36m), Paper 2 Language Use and Comprehension, Paper 3 Listening, Paper 4 Oral (reading aloud; photo-based conversation).",
};

/** One line of syllabus topics for a primary level and subject, or "" if none applies. */
export function primaryTopics(level: string, subject?: string, stream?: Stream) {
  const foundation = stream === "Foundation";
  switch (subject) {
    case "Mathematics":
      return (foundation && MATHS_FOUNDATION[level]) || MATHS[level] || "";
    case "Science":
      return SCIENCE[level] ? SCIENCE[level] + (foundation ? (SCIENCE_FOUNDATION_NOTE[level] ?? "") : "") : "";
    case "English":
      return ENGLISH[level] || "";
    default:
      return "";
  }
}
