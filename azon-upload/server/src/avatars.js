export const ANIME_AVATARS = [
  {
    id: 'warrior-kael',
    name: 'Kaelen',
    title: 'Emberblade Vanguard',
    category: 'Warrior',
    accent: '#f59e0b',
    url: '/avatars/warrior-kael.jpg',
    lore: 'A scarred dungeon vanguard wielding an obsidian greatsword forged in abyssal fire.',
  },
  {
    id: 'mage-lyra',
    name: 'Lyra',
    title: 'Astral Sigil Weaver',
    category: 'Mage',
    accent: '#38bdf8',
    url: '/avatars/mage-lyra.jpg',
    lore: 'Keeper of the Midnight Athenaeum who commands luminous arcane circles.',
  },
  {
    id: 'dragon-ryujin',
    name: 'Ryujin',
    title: 'Crimson Wyrm Sovereign',
    category: 'Dragon',
    accent: '#ef4444',
    url: '/avatars/dragon-ryujin.jpg',
    lore: 'An ancient dragon walking in humanoid form, cloaked in volcanic imperial flame.',
  },
  {
    id: 'paladin-aurelia',
    name: 'Aurelia',
    title: 'Dawnshield Templar',
    category: 'Knight',
    accent: '#fbbf24',
    url: '/avatars/paladin-aurelia.jpg',
    lore: 'Unbroken guardian of the radiant sanctum whose sun-runes repel shadow.',
  },
  {
    id: 'valkyrie-freya',
    name: 'Freya',
    title: 'Frostwing Valkyrie',
    category: 'Warrior',
    accent: '#67e8f9',
    url: '/avatars/valkyrie-freya.jpg',
    lore: 'Warden of the Frozen Citadel, crowned in silver wings and glacial crystal.',
  },
  {
    id: 'adventurer-ren',
    name: 'Ren',
    title: 'Jade Mist Strider',
    category: 'Adventurer',
    accent: '#34d399',
    url: '/avatars/adventurer-ren.jpg',
    lore: 'Swift ruin-delver armed with twin jade daggers who outpaces dungeon traps.',
  },
  {
    id: 'hero-akira',
    name: 'Akira',
    title: 'Tempest Spire Hero',
    category: 'Hero',
    accent: '#818cf8',
    url: '/avatars/hero-akira.jpg',
    lore: 'Challenger of the Storm Spire whose blade channels thunder and starlight.',
  },
];

export function findAvatarById(avatarId) {
  return ANIME_AVATARS.find((a) => a.id === avatarId) || ANIME_AVATARS[0];
}
