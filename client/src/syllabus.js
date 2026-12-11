export const SYLLABI = {
  "0580": {
    code: "0580",
    slug: "mathematics",
    name: "Mathematics",
    tier: "Extended (Papers 2 & 4)",
    topics: [
      { id: "number", name: "Number", description: "Indices, standard form, surds, bounds, percentages, ratio & proportion" },
      { id: "algebra", name: "Algebra and Graphs", description: "Quadratics, functions, sequences, algebraic fractions, inequalities, differentiation" },
      { id: "coordinate-geometry", name: "Coordinate Geometry", description: "Straight-line graphs, gradients, parallel & perpendicular lines, midpoints" },
      { id: "geometry", name: "Geometry", description: "Similarity, congruence, symmetry, angle properties, circle theorems, loci" },
      { id: "mensuration", name: "Mensuration", description: "Perimeter, area, volume & surface area of prisms, cylinders, spheres, cones, sectors" },
      { id: "trigonometry", name: "Trigonometry", description: "Pythagoras, SOHCAHTOA, sine & cosine rules, 3D trigonometry, trig graphs" },
      { id: "vectors-transformations", name: "Vectors and Transformations", description: "Column vectors, vector geometry, reflections, rotations, translations, enlargements" },
      { id: "probability", name: "Probability", description: "Combined events, tree diagrams, Venn diagrams, conditional probability" },
      { id: "statistics", name: "Statistics", description: "Histograms, cumulative frequency, quartiles, interquartile range, scatter diagrams" }
    ]
  },
  "0625": {
    code: "0625",
    slug: "physics",
    name: "Physics",
    tier: "Extended (Papers 2, 4 & 6)",
    topics: [
      { id: "motion-forces-energy", name: "Motion, Forces and Energy", description: "Kinematics, momentum, moments, Hooke's law, work, power, efficiency, pressure" },
      { id: "thermal-physics", name: "Thermal Physics", description: "Kinetic particle model, gas laws, specific heat capacity, latent heat, thermal transfer" },
      { id: "waves", name: "Waves", description: "Wave properties, reflection, refraction, total internal reflection, lenses, EM spectrum, sound" },
      { id: "electricity-magnetism", name: "Electricity and Magnetism", description: "Circuits, resistance, potential dividers, electromagnetism, motors, generators, transformers" },
      { id: "nuclear-physics", name: "Nuclear Physics", description: "Atomic model, alpha/beta/gamma decay, half-life, nuclear fission & fusion, safety" },
      { id: "space-physics", name: "Space Physics", description: "Earth & Solar System, orbital speed, life cycle of stars, redshift, Hubble's law, CMBR" }
    ]
  },
  "0620": {
    code: "0620",
    slug: "chemistry",
    name: "Chemistry",
    tier: "Extended (Papers 2, 4 & 6)",
    topics: [
      { id: "states-of-matter", name: "States of Matter", description: "Kinetic theory, heating/cooling curves, diffusion, Brownian motion" },
      { id: "atoms-elements-compounds", name: "Atoms, Elements and Compounds", description: "Atomic structure, isotopes, ionic, covalent & metallic bonding, giant structures" },
      { id: "stoichiometry", name: "Stoichiometry", description: "Moles, Avogadro constant, empirical/molecular formulas, reacting masses, gas volumes, titration" },
      { id: "electrochemistry", name: "Electrochemistry", description: "Electrolysis of molten & aqueous solutions, half-equations, electroplating, fuel cells" },
      { id: "chemical-energetics", name: "Chemical Energetics", description: "Exothermic & endothermic reactions, bond energy calculations, reaction pathway diagrams" },
      { id: "chemical-reactions", name: "Chemical Reactions", description: "Rates of reaction, collision theory, reversible reactions, equilibrium, redox" },
      { id: "acids-bases-salts", name: "Acids, Bases and Salts", description: "Proton transfer, strong vs weak acids, oxides, salt preparation, qualitative analysis" },
      { id: "periodic-table", name: "The Periodic Table", description: "Group I, Group VII, transition elements, noble gases, periodic trends" },
      { id: "metals", name: "Metals", description: "Reactivity series, extraction of iron & aluminium, corrosion, alloys" },
      { id: "chemistry-environment", name: "Chemistry of the Environment", description: "Water treatment, air composition, pollutants, greenhouse gases, Haber & Contact processes" },
      { id: "organic-chemistry", name: "Organic Chemistry", description: "Alkanes, alkenes, alcohols, carboxylic acids, esters, addition & condensation polymers" },
      { id: "experimental-techniques", name: "Experimental Techniques", description: "Chromatography, distillation, crystallization, titration apparatus, ion & gas tests" }
    ]
  },
  "0606": {
    code: "0606",
    slug: "additional-mathematics",
    name: "Additional Mathematics",
    shortName: "Add Maths",
    tier: "IGCSE Syllabus (0606)",
    topics: [
      {
        id: "functions",
        name: "Functions",
        description: "Function notation, domain, range, one-one/many-one functions, inverse functions, and composite functions",
      },
      {
        id: "quadratic-functions",
        name: "Quadratic Functions",
        description: "Completing the square, vertex/turning points, roots, discriminant conditions, and quadratic inequalities",
      },
      {
        id: "factors-of-polynomials",
        name: "Factors of Polynomials",
        description: "Remainder theorem, factor theorem, polynomial division, and solving cubic equations",
      },
      {
        id: "equations-inequalities-graphs",
        name: "Equations, Inequalities and Graphs",
        description: "Modulus equations/inequalities, sketching/interpreting graphs, and substitution into quadratics",
      },
      {
        id: "simultaneous-equations",
        name: "Simultaneous Equations",
        description: "Solving linear and non-linear simultaneous equations in two unknowns algebraically and graphically",
      },
      {
        id: "logarithmic-exponential-functions",
        name: "Logarithmic and Exponential Functions",
        description: "Laws of logarithms, change of base, exponential and logarithmic equations, and graphs of $e^x$ and $\\ln x$",
      },
      {
        id: "straight-line-graphs",
        name: "Straight-Line Graphs",
        description: "Parallel and perpendicular lines, midpoints, perpendicular bisectors, and reducing non-linear equations to linear form",
      },
      {
        id: "coordinate-geometry-circle",
        name: "Coordinate Geometry of the Circle",
        description: "Circle equations, centre and radius, tangents, normals, and intersections of lines or circles",
      },
      {
        id: "circular-measure",
        name: "Circular Measure",
        description: "Radian measure, arc length $s = r\\theta$, sector area $\\frac{1}{2}r^2\\theta$, and segment problems",
      },
      {
        id: "trigonometry",
        name: "Trigonometry",
        description: "Exact values, six trigonometric functions, identities, trigonometric graphs, and solving trigonometric equations",
      },
      {
        id: "permutations-combinations",
        name: "Permutations and Combinations",
        description: "Factorial notation, arrangements ($^nP_r$), selections ($^nC_r$), and combined counting problems",
      },
      {
        id: "series",
        name: "Series",
        description: "Binomial theorem expansion, general term, arithmetic and geometric progressions, and sum to infinity",
      },
      {
        id: "vectors-two-dimensions",
        name: "Vectors in Two Dimensions",
        description: "Vector notation, magnitude, unit vectors, position vectors, scalar multiplication, and geometric proofs",
      },
      {
        id: "calculus",
        name: "Calculus",
        description: "Differentiation rules (chain, product, quotient), tangents/normals, stationary points, rates of change, integration, area, and kinematics",
      },
    ],
  },
  "0610": {
    code: "0610",
    slug: "biology",
    name: "Biology",
    shortName: "Biology",
    tier: "Extended Tier (0610)",
    topics: [
      {
        id: "characteristics-classification",
        name: "Characteristics and Classification of Living Organisms",
        description: "Characteristics of living organisms, species and binomial system, dichotomous keys, and classification features",
      },
      {
        id: "organisation-of-organism",
        name: "Organisation of the Organism",
        description: "Animal, plant, and bacterial cell structures, specialised cells, levels of organisation, and magnification calculations",
      },
      {
        id: "movement-into-out-of-cells",
        name: "Movement into and out of Cells",
        description: "Diffusion, osmosis, water potential, turgor/plasmolysis, and active transport",
      },
      {
        id: "biological-molecules",
        name: "Biological Molecules",
        description: "Carbohydrates, fats/lipids, proteins, food tests, roles of water, and DNA structure",
      },
      {
        id: "enzymes",
        name: "Enzymes",
        description: "Enzyme action and specificity, temperature and pH effects, denaturation, and enzyme investigations",
      },
      {
        id: "plant-nutrition",
        name: "Plant Nutrition",
        description: "Photosynthesis equations, limiting factors, leaf structure and adaptations, and mineral ion requirements",
      },
      {
        id: "human-nutrition",
        name: "Human Nutrition",
        description: "Balanced diet, alimentary canal, mechanical and chemical digestion, bile, and absorption in villi",
      },
      {
        id: "transport-in-plants",
        name: "Transport in Plants",
        description: "Xylem and phloem, water uptake, transpiration and its rate factors, and translocation",
      },
      {
        id: "transport-in-animals",
        name: "Transport in Animals",
        description: "Double circulation, heart structure and coronary heart disease, blood vessels, and blood components",
      },
      {
        id: "diseases-and-immunity",
        name: "Diseases and Immunity",
        description: "Pathogens and transmission, body defences, active and passive immunity, vaccination, and antibodies",
      },
      {
        id: "gas-exchange-in-humans",
        name: "Gas Exchange in Humans",
        description: "Gas-exchange surface features, breathing mechanics, effects of exercise, and smoking effects",
      },
      {
        id: "respiration",
        name: "Respiration",
        description: "Aerobic and anaerobic respiration in humans and yeast, equations, and oxygen debt",
      },
      {
        id: "excretion-in-humans",
        name: "Excretion in Humans",
        description: "Kidney and nephron function, filtration and reabsorption, urea removal, and dialysis",
      },
      {
        id: "coordination-and-response",
        name: "Coordination and Response",
        description: "Nervous system and reflex arc, the eye, hormones, homeostasis, and tropisms/auxins",
      },
      {
        id: "drugs",
        name: "Drugs",
        description: "Medicinal drugs, antibiotics and antibiotic resistance, and misused drugs",
      },
      {
        id: "reproduction",
        name: "Reproduction",
        description: "Asexual and sexual reproduction, plant reproduction, human reproduction, menstrual cycle hormones, and STIs",
      },
      {
        id: "inheritance",
        name: "Inheritance",
        description: "Chromosomes, genes, DNA and protein synthesis, mitosis and meiosis, and monohybrid inheritance",
      },
      {
        id: "variation-and-selection",
        name: "Variation and Selection",
        description: "Continuous and discontinuous variation, adaptive features, natural selection, and selective breeding",
      },
      {
        id: "organisms-and-their-environment",
        name: "Organisms and Their Environment",
        description: "Energy flow, food chains and webs, nutrient/carbon/nitrogen cycles, and population growth",
      },
      {
        id: "human-influences-on-ecosystems",
        name: "Human Influences on Ecosystems",
        description: "Food supply, habitat destruction, pollution and eutrophication, and conservation",
      },
      {
        id: "biotechnology-and-genetic-modification",
        name: "Biotechnology and Genetic Modification",
        description: "Use of microorganisms and fermenters, enzymes/insulin production, and genetic modification",
      },
    ],
  }
};

export function getSubjectBySlug(slug) {
  if (!slug) return null;
  return Object.values(SYLLABI).find((subj) => subj.slug === slug) || null;
}
