export interface GenreOption {
  category: string;
  name: string;
  description: string;
}

export const CURATED_GENRES: GenreOption[] = [
  // Crime & Suspense
  { category: 'Crime & Suspense', name: 'Mystery', description: 'Solving a puzzle, secret, or unexplained event (often a "whodunit").' },
  { category: 'Crime & Suspense', name: 'Detective Fiction', description: 'Focuses on an investigator (amateur, police, or private eye) solving a case.' },
  { category: 'Crime & Suspense', name: 'Crime Fiction', description: 'Centers on criminal acts, investigations, and the criminal underworld.' },
  { category: 'Crime & Suspense', name: 'Noir / Hardboiled', description: 'Cynical, gritty crime stories set in dark urban environments.' },
  { category: 'Crime & Suspense', name: 'Cozy Mystery', description: 'Lighthearted mysteries in small towns with no graphic violence.' },
  { category: 'Crime & Suspense', name: 'Thriller & Suspense', description: 'Fast-paced, high-stakes tension focused on preventing a disaster.' },
  { category: 'Crime & Suspense', name: 'Psychological Thriller', description: 'Mind games, unreliable narrators, and mental manipulation.' },
  { category: 'Crime & Suspense', name: 'Legal / Medical / Political Thriller', description: 'High-stakes suspense set in courtrooms, hospitals, or government.' },
  { category: 'Crime & Suspense', name: 'Espionage / Spy Fiction', description: 'Secret agents, international intrigue, and covert operations.' },

  // Mythology & Fantasy
  { category: 'Mythology & Fantasy', name: 'Mythological Fiction / Thriller', description: 'Stories or thrillers rooted in ancient myths, gods, and legends.' },
  { category: 'Mythology & Fantasy', name: 'High / Epic Fantasy', description: 'Magic, mythical creatures, and battles in entirely fictional worlds.' },
  { category: 'Mythology & Fantasy', name: 'Urban Fantasy', description: 'Magic and supernatural beings hidden in modern-day cities.' },
  { category: 'Mythology & Fantasy', name: 'Dark Fantasy', description: 'Fantasy blended with grim, terrifying, or horror elements.' },
  { category: 'Mythology & Fantasy', name: 'Sword and Sorcery', description: 'Action-heavy fantasy focusing on individual heroes and battles.' },
  { category: 'Mythology & Fantasy', name: 'Magical Realism', description: 'Subtle magical elements woven into an otherwise realistic world.' },
  { category: 'Mythology & Fantasy', name: 'Folklore & Fairy Tale Retellings', description: 'Classic fables or folk tales reimagined from new perspectives.' },

  // Horror & Dark
  { category: 'Horror & Dark', name: 'Supernatural Horror', description: 'Ghosts, demons, curses, and haunted locations.' },
  { category: 'Horror & Dark', name: 'Psychological Horror', description: 'Fear driven by paranoia, guilt, madness, and emotional distress.' },
  { category: 'Horror & Dark', name: 'Gothic Fiction', description: 'Dark, atmospheric tales featuring old castles, decay, and romance.' },
  { category: 'Horror & Dark', name: 'Cosmic / Lovecraftian Horror', description: 'Terror of the unknown, insignificance of humanity, and alien gods.' },
  { category: 'Horror & Dark', name: 'Body / Splatter Horror', description: 'Graphic focus on physical mutation, gore, and visceral fear.' },

  // Sci-Fi & Speculative
  { category: 'Sci-Fi & Speculative', name: 'Hard Science Fiction', description: 'Driven by strict scientific accuracy, physics, and engineering.' },
  { category: 'Sci-Fi & Speculative', name: 'Space Opera', description: 'Grand adventures, empires, and wars set across outer space.' },
  { category: 'Sci-Fi & Speculative', name: 'Cyberpunk', description: 'High-tech futures paired with low-life, oppressive societies.' },
  { category: 'Sci-Fi & Speculative', name: 'Dystopian / Post-Apocalyptic', description: 'Survival in oppressive future societies or after global collapse.' },
  { category: 'Sci-Fi & Speculative', name: 'Time Travel & Alternate History', description: 'Changing past events or exploring "what if" historical timelines.' },

  // Romance
  { category: 'Romance', name: 'Contemporary Romance', description: 'Love stories set in the modern world.' },
  { category: 'Romance', name: 'Historical Romance', description: 'Love stories set in past eras (e.g., Regency or Victorian).' },
  { category: 'Romance', name: 'Paranormal / Fantasy Romance (Romantasy)', description: 'Romance involving vampires, shifters, fae, or magic.' },
  { category: 'Romance', name: 'Romantic Suspense', description: 'Combines a central love story with a thriller or mystery plot.' },

  // Realism & Past
  { category: 'Realism & Past', name: 'Literary Fiction', description: 'Character-driven stories focusing on human nature and prose style.' },
  { category: 'Realism & Past', name: 'Contemporary / Realistic Fiction', description: 'Relatable, everyday life stories set in the present.' },
  { category: 'Realism & Past', name: 'Coming-of-Age (Bildungsroman)', description: "Focuses on a protagonist's moral and psychological growth from youth." },
  { category: 'Realism & Past', name: 'Historical Fiction', description: 'Fictional stories set in accurately researched past time periods.' },
  { category: 'Realism & Past', name: 'Action & Adventure', description: 'Physical quests, treasure hunts, survival, and perilous journeys.' },
  { category: 'Realism & Past', name: 'War & Military Fiction', description: 'Stories centered on combat, soldiers, and the realities of war.' },
  { category: 'Realism & Past', name: 'Western', description: 'Stories set in the 19th-century American frontier.' },

  // Humor & Niche
  { category: 'Humor & Niche', name: 'Satire & Parody', description: 'Using humor and exaggeration to critique society or other works.' },
  { category: 'Humor & Niche', name: 'Absurdist / Surrealist Fiction', description: 'Bizarre, dreamlike, or illogical plots that defy convention.' },

  // Nonfiction
  { category: 'Nonfiction', name: 'True Crime', description: 'Nonfiction investigations into real-life murders and criminals.' },
  { category: 'Nonfiction', name: 'Biography & Autobiography', description: 'The life story of a real person, written by others or themselves.' },
  { category: 'Nonfiction', name: 'Memoir', description: "Personal reflections on specific memories or eras of the author's life." },
  { category: 'Nonfiction', name: 'History & Journalism', description: 'Factual accounts of past events, wars, and investigative reporting.' },
  { category: 'Nonfiction', name: 'Self-Help & Personal Development', description: 'Guides on habits, productivity, mental health, and success.' },
  { category: 'Nonfiction', name: 'Philosophy & Psychology', description: 'Explorations of human thought, existence, ethics, and behavior.' },
  { category: 'Nonfiction', name: 'Science, Nature & Travel', description: 'Books on discoveries, the environment, and travelogues.' },
  { category: 'Nonfiction', name: 'Business, Finance & Politics', description: 'Economics, leadership, investing, and political analysis.' },

  // Verse & Drama
  { category: 'Verse & Drama', name: 'Poetry & Plays', description: 'Verse collections, epics, tragedies, and theatrical scripts.' },

  // Visual & Age
  { category: 'Visual & Age', name: 'Graphic Novels, Comics & Manga', description: 'Storytelling through sequential art and illustrations.' },
  { category: 'Visual & Age', name: "Children's, Middle Grade & Young Adult (YA)", description: 'Books tailored specifically to younger readers and teens.' },
];

export const GENRE_CATEGORIES: string[] = Array.from(
  new Set(CURATED_GENRES.map((g) => g.category))
);
