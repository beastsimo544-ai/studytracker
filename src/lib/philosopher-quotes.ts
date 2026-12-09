export type PhilosopherQuote = {
  text: string;
  author: string;
};

export const PHILOSOPHER_QUOTES: readonly PhilosopherQuote[] = [
  {
    text: "We are what we repeatedly do. Excellence, then, is not an act, but a habit.",
    author: "Aristotle",
  },
  {
    text: "The roots of education are bitter, but the fruit is sweet.",
    author: "Aristotle",
  },
  {
    text: "For the things we have to learn before we can do them, we learn by doing them.",
    author: "Aristotle",
  },
  {
    text: "No longer talk about what a good person should be, be one.",
    author: "Marcus Aurelius",
  },
  {
    text: "Concentrate every minute like a Roman on doing what is in front of you with precise seriousness.",
    author: "Marcus Aurelius",
  },
  {
    text: "You have power over your mind — not outside events. Realize this, and you will find strength.",
    author: "Marcus Aurelius",
  },
  {
    text: "The impediment to action advances action. What stands in the way becomes the way.",
    author: "Marcus Aurelius",
  },
  {
    text: "At dawn, when you have trouble getting up, remember: I have to go to work as a human being.",
    author: "Marcus Aurelius",
  },
  {
    text: "Difficulties strengthen the mind, as labor does the body.",
    author: "Seneca",
  },
  {
    text: "If a person knows not to which port they steer, no wind is favorable.",
    author: "Seneca",
  },
  {
    text: "To be everywhere is to be nowhere.",
    author: "Seneca",
  },
  {
    text: "It is not that we have a short time to live, but that we waste a lot of it.",
    author: "Seneca",
  },
  {
    text: "While we are postponing, life speeds by.",
    author: "Seneca",
  },
  {
    text: "Luck is what happens when preparation meets opportunity.",
    author: "Seneca",
  },
  {
    text: "No person is free who is not master of themselves.",
    author: "Epictetus",
  },
  {
    text: "First say to yourself what you would be; and then do what you have to do.",
    author: "Epictetus",
  },
  {
    text: "How long are you going to wait before you demand the best for yourself?",
    author: "Epictetus",
  },
  {
    text: "Progress is not achieved by luck or accident, but by working on yourself daily.",
    author: "Epictetus",
  },
  {
    text: "It does not matter how slowly you go as long as you do not stop.",
    author: "Confucius",
  },
  {
    text: "Learning without thought is labor lost; thought without learning is perilous.",
    author: "Confucius",
  },
  {
    text: "When it is obvious that the goals cannot be reached, don't adjust the goals — adjust the action steps.",
    author: "Confucius",
  },
  {
    text: "The journey of a thousand miles begins with a single step.",
    author: "Lao Tzu",
  },
  {
    text: "To become learned, each day add something.",
    author: "Lao Tzu",
  },
  {
    text: "Mastering others is strength; mastering yourself is true power.",
    author: "Lao Tzu",
  },
  {
    text: "To a mind that is still, the whole universe surrenders.",
    author: "Lao Tzu",
  },
  {
    text: "The unexamined life is not worth living.",
    author: "Socrates",
  },
  {
    text: "The only true wisdom is in knowing you know nothing.",
    author: "Socrates",
  },
  {
    text: "Courage is knowing what not to fear.",
    author: "Plato",
  },
  {
    text: "A good decision is based on knowledge and not on numbers.",
    author: "Plato",
  },
  {
    text: "He who has a why to live for can bear almost anyhow.",
    author: "Friedrich Nietzsche",
  },
  {
    text: "Day by day, what you choose, what you think, and what you do is who you become.",
    author: "Heraclitus",
  },
  {
    text: "The soul is dyed the color of its thoughts.",
    author: "Heraclitus",
  },
  {
    text: "All things excellent are as difficult as they are rare.",
    author: "Baruch Spinoza",
  },
  {
    text: "In the depth of winter, I finally learned that within me there lay an invincible summer.",
    author: "Albert Camus",
  },
  {
    text: "If you accomplish something good with hard work, the labor passes quickly, but the good endures.",
    author: "Musonius Rufus",
  },
  {
    text: "All of humanity's problems stem from an inability to sit quietly in a room alone.",
    author: "Blaise Pascal",
  },
];

export function getPhilosopherQuoteForSlot(
  seedKey: string,
  slotIndex = 0
): PhilosopherQuote {
  const input = `${seedKey}:${slotIndex}`;
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const index = (hash >>> 0) % PHILOSOPHER_QUOTES.length;
  return PHILOSOPHER_QUOTES[index];
}

export function formatPhilosopherQuote(quote: PhilosopherQuote): string {
  return `"${quote.text}" — ${quote.author}`;
}
