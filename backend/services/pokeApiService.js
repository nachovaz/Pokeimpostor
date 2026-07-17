const BASE_URL = "https://pokeapi.co/api/v2";
const MAX_POKEMON = 1025;

export async function getRandomPokemon() {
  const id = Math.floor(Math.random() * MAX_POKEMON) + 1;

  const [pokemonRes, speciesRes] = await Promise.all([
    fetch(`${BASE_URL}/pokemon/${id}`),
    fetch(`${BASE_URL}/pokemon-species/${id}`),
  ]);

  if (!pokemonRes.ok || !speciesRes.ok) {
    throw new Error(`Failed to fetch Pokémon #${id}`);
  }

  const pokemon = await pokemonRes.json();
  const species = await speciesRes.json();

  return {
    id: pokemon.id,
    name: pokemon.name,
    sprite: pokemon.sprites.other["official-artwork"].front_default,
    clues: {
      types: pokemon.types.map((t) => t.type.name),
      height: pokemon.height,
      weight: pokemon.weight,
      color: species.color.name,
      generation: species.generation.name,
    },
  };
}
