import type { CreationInput } from "../../src/application/contracts";

export const example = (): CreationInput => ({
  name: "Mara Voss",
  origin: "An archivist of Venice, born in 1390.",
  chronology: "Venice, 1428",
  skills: [
    "Read the language of the courts",
    "Move unseen through the canals",
    "A voice people trust",
  ],
  resources: [
    { description: "A small house above the water", stationary: true },
    { description: "My father’s silver compass", stationary: false },
    { description: "A nobleman’s sealed letters", stationary: false },
  ],
  mortals: [
    { name: "Elena Bellini", description: "A physician and my oldest friend." },
    {
      name: "Luca Voss",
      description: "My brother, a sailor who distrusts the nobility.",
    },
    {
      name: "Sofia Rinaldi",
      description: "A rival archivist who knows my secrets.",
    },
  ],
  immortal: {
    name: "The Pale Abbot",
    description: "A deathless scholar who made me what I am.",
  },
  mark: "My reflection arrives a moment too late.",
  concealment: "I keep mirrors covered.",
  memories: [
    {
      theme: "Before the night",
      experience:
        "I am Mara, an archivist born in Venice; I believed every life could be preserved in writing.",
    },
    {
      theme: "My brother",
      experience:
        "I gave Luca our father’s compass; I feared that he would never find his way home.",
    },
    {
      theme: "Unpaid debts",
      experience:
        "Elena hid me in my house when the city guards came; I promised to repay her kindness.",
    },
    {
      theme: "A borrowed name",
      experience:
        "Sofia found the nobleman’s letters in my desk; I spoke a lie she chose to believe.",
    },
    {
      theme: "The transformation",
      experience:
        "The Pale Abbot offered me an endless life among his books; when I accepted, my reflection began to lag behind me.",
    },
  ],
});
