import { createInterface } from 'node:readline/promises';
import { topicList } from './render.js';
import { chosenTopics, MAX_TOPICS, namesOf, parseTopics, TOPICS } from './topics.js';

/** Asks until the answer makes sense. Enter keeps what's there; Ctrl+C changes nothing. */
export async function askTopics(input = process.stdin, output = process.stdout) {
  const current = chosenTopics();
  const terminal = createInterface({ input, output });
  const gaveUp = new Promise((_, reject) => terminal.once('close', () => reject(new Error('\nNothing was changed.'))));
  gaveUp.catch(() => {}); // we close it ourselves once there's an answer
  output.write(`What do you want to read about? Choose up to ${MAX_TOPICS}.\n\n${topicList(TOPICS, current)}\n\n`);
  try {
    for (;;) {
      const question = `Type the numbers, like 1 3 5, or press Enter for ${namesOf(current)}: `;
      const answer = await Promise.race([terminal.question(question), gaveUp]);
      if (!answer.trim()) return current;
      try {
        return parseTopics(answer);
      } catch (e) {
        output.write(`${e.message}\n`);
      }
    }
  } finally {
    terminal.close();
  }
}
