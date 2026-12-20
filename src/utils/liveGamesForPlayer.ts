import { GameItem, TicketItem } from '../types';

/** Games for deposit / withdraw / ID forms — catalog plus any game the player already has a ticket for. */
export function liveGamesForPlayer(catalog: GameItem[], tickets: TicketItem[] = []): GameItem[] {
  const byName = new Map<string, GameItem>();

  for (const g of catalog || []) {
    if (g.enabled === false) continue;
    const name = String(g.name || '').trim();
    if (!name) continue;
    byName.set(name.toLowerCase(), g);
  }

  for (const ticket of tickets || []) {
    const name = String(ticket.game || '').trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (byName.has(key)) continue;
    const slug = key.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'game';
    byName.set(key, {
      id: slug,
      name,
      slug,
      tag: 'Live',
      category: 'Hot',
      platforms: [],
      minDeposit: 10,
      playersOnline: 0,
      accentFrom: '#2563EB',
      accentTo: '#06B6D4',
      initials: name.slice(0, 2).toUpperCase(),
      imageUrl: '',
      downloadUrl: '#',
    });
  }

  return Array.from(byName.values()).sort((a, b) => a.name.localeCompare(b.name));
}