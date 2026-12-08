import type { Book, Format } from '../db'

const editions = [
  ['secret-garden', 'The Secret Garden', 'Frances Hodgson Burnett', '#2c5942'],
  ['alice', 'Alice’s Adventures in Wonderland', 'Lewis Carroll', '#8c4430'],
  ['pride', 'Pride and Prejudice', 'Jane Austen', '#264963'],
  ['frankenstein', 'Frankenstein', 'Mary Shelley', '#4b5759'],
  ['treasure', 'Treasure Island', 'Robert Louis Stevenson', '#823f2a'],
  ['little-women', 'Little Women', 'Louisa May Alcott', '#733447'],
  ['jungle', 'The Jungle Book', 'Rudyard Kipling', '#235449'],
  ['time-machine', 'The Time Machine', 'H. G. Wells', '#8a632b'],
  ['persuasion', 'Persuasion', 'Jane Austen', '#345873'],
  ['wind', 'The Wind in the Willows', 'Kenneth Grahame', '#3b5c42'],
  ['moby-dick', 'Moby-Dick', 'Herman Melville', '#25435c'],
  ['dracula', 'Dracula', 'Bram Stoker', '#6b2938'],
  ['emma', 'Emma', 'Jane Austen', '#21545c'],
  ['odyssey', 'The Odyssey', 'Homer', '#85462f'],
  ['heights', 'Wuthering Heights', 'Emily Brontë', '#583b59'],
  ['cities', 'A Tale of Two Cities', 'Charles Dickens', '#354566'],
  ['songs', 'Songs of Innocence', 'William Blake', '#8c5d30'],
]
export const samples: Book[] = editions.map(([slug, title, author, color], i) => {
  const format: Format = slug === 'songs' ? 'pdf' : 'epub'
  return { id: slug === 'songs' ? -11 : -(i < 10 ? i + 1 : i + 2), title, author, color, format, added: -i, sample: import.meta.env.BASE_URL + 'samples/' + slug + '.' + format }
})
