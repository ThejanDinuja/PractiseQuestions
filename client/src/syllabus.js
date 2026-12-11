export const SYLLABI = {
  "0580": {
    code: "0580",
    slug: "mathematics",
    name: "Mathematics",
    tier: "Extended (Papers 2 & 4)",
    accent: "indigo",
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
    accent: "sky",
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
    accent: "emerald",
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
  }
};

export function getSubjectBySlug(slug) {
  return Object.values(SYLLABI).find((s) => s.slug === slug) || null;
}
