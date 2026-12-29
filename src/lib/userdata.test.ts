import { describe, expect, it } from 'vitest'
import type { ProviderDetail } from '@/types/studio'
import { buildStudio, singleFromDetail } from './merges'
import { issueBody, parseIssueBody } from './sync'
import { EMPTY_USERDATA, addNote, applyEdits, copyRatings, deleteNote, editNote, editOf, mergeUserData, notesOf, ownStudios, ratingCount, ratingOf, setEdit, setRating } from './userdata'

const det = (p: 'urbanSportsClub' | 'wellpass', id: string, name: string): ProviderDetail => ({
  sourceId: id, source: 'official', key: `${p}:official:${id}`, name, url: null,
  address: { street: 'Weg 1', postalCode: '10115', city: 'Berlin', district: null }, plans: null, categories: null, fetchedAt: null,
})
const u = singleFromDetail('urbanSportsClub', det('urbanSportsClub', '1', 'Massage Studio'), 'usc-1')
const w = singleFromDetail('wellpass', det('wellpass', 'a', 'Massage WP'), 'wp-a')

describe('Bewertungen, Notizen, Korrekturen', () => {
  it('Bewertung je Profil und bleibt nach Zusammenführung erhalten', () => {
    let d = setRating(EMPTY_USERDATA, 'Martin', w, 'dislike')
    expect(ratingOf(d, 'Martin', w)).toBe('dislike')
    expect(ratingOf(d, 'Anna', w)).toBeNull()
    const merged = buildStudio([{ provider: 'urbanSportsClub', detail: u.providerDetails.urbanSportsClub! }, { provider: 'wellpass', detail: w.providerDetails.wellpass! }], 'usc-1')
    expect(ratingOf(d, 'Martin', merged)).toBe('dislike')
    d = setRating(d, 'Martin', merged, 'like')
    expect(ratingOf(d, 'Martin', merged)).toBe('like')
  })
  it('Notizen hinzufügen, löschen', () => {
    let d = addNote(EMPTY_USERDATA, u, 'Massage kostet 20 € Zuzahlung', 'Martin')
    expect(notesOf(d, u).map((n) => n.text)).toEqual(['Massage kostet 20 € Zuzahlung'])
    d = deleteNote(d, notesOf(d, u)[0].id, 'Martin')
    expect(notesOf(d, u)).toHaveLength(0)
  })
  describe('eigene Notizen bearbeiten (#5)', () => {
    const start = addNote(EMPTY_USERDATA, u, 'Zuzahlung 20 Eruo', 'Martin')
    const [note] = notesOf(start, u)
    /** Notiz mit festem Zeitpunkt, damit die Reihenfolge der Änderungen feststeht */
    const at = (patch: Partial<typeof note>) => ({ ...EMPTY_USERDATA, notes: { 'urbanSportsClub:official:1': [{ ...note, at: '2026-12-01T10:00:00.000Z', ...patch }] } })

    it('ändert den Text und merkt sich, wann', () => {
      const [n] = notesOf(editNote(start, note.id, '  Zuzahlung 20 Euro ', 'Martin'), u)
      expect(n).toMatchObject({ id: note.id, text: 'Zuzahlung 20 Euro', at: note.at, author: 'Martin' })
      expect(n.editedAt).toBeTruthy()
    })

    it('lässt fremde, leere, unveränderte und gelöschte Notizen in Ruhe', () => {
      expect(editNote(start, note.id, 'Anders', 'Anna')).toEqual(start)
      expect(editNote(start, note.id, '  ', 'Martin')).toEqual(start)
      expect(editNote(start, note.id, note.text, 'Martin')).toEqual(start)
      const gone = deleteNote(start, note.id, 'Martin')
      expect(editNote(gone, note.id, 'Anders', 'Martin')).toEqual(gone)
    })

    it('löscht nur eigene Notizen und erhält fremde sowie bereits gelöschte unverändert', () => {
      expect(deleteNote(start, note.id, 'Anna')).toEqual(start)
      const gone = deleteNote(start, note.id, 'Martin')
      expect(notesOf(gone, u)).toEqual([])
      expect(gone.notes['urbanSportsClub:official:1'][0]).toMatchObject({ id: note.id, deleted: true })
      expect(deleteNote(gone, note.id, 'Martin')).toEqual(gone)
    })

    it('der neuere Stand gewinnt beim Sync, egal in welcher Richtung', () => {
      const old = at({ text: 'alt' })
      const edited = at({ text: 'neu', editedAt: '2026-12-02T10:00:00.000Z' })
      const deleted = at({ at: '2026-12-03T10:00:00.000Z', text: 'neu', editedAt: '2026-12-02T10:00:00.000Z', deleted: true })
      for (const m of [mergeUserData(old, edited), mergeUserData(edited, old)]) expect(notesOf(m, u)[0].text).toBe('neu')
      for (const m of [mergeUserData(edited, deleted), mergeUserData(deleted, edited)]) expect(notesOf(m, u)).toEqual([])
      expect(parseIssueBody(issueBody({ decisions: [], userdata: edited })).userdata).toEqual(edited)
    })
  })
  it('Korrekturen werden angewendet und lassen sich zurücksetzen', () => {
    let d = setEdit(EMPTY_USERDATA, u, { name: 'Richtiger Name', hint: 'Nur mit Zuzahlung' }, 'Martin')
    const [e] = applyEdits([u], d)
    expect(e.name).toBe('Richtiger Name')
    expect(e.userHint).toBe('Nur mit Zuzahlung')
    d = setEdit(d, u, { name: null }, 'Martin')
    expect(editOf(d, u).name).toBeUndefined()
    expect(applyEdits([u], d)[0].name).toBe('Massage Studio')
  })
  it('Zusammenführen zweier Geräte: nichts geht verloren, Neueres gewinnt', async () => {
    const a = addNote(setRating(EMPTY_USERDATA, 'Martin', u, 'like'), u, 'Notiz Handy', 'Martin')
    await new Promise((r) => setTimeout(r, 5))
    const b = addNote(setRating(EMPTY_USERDATA, 'Martin', u, 'dislike'), u, 'Notiz PC', 'Martin')
    const m = mergeUserData(a, b)
    expect(notesOf(m, u).map((n) => n.text).sort()).toEqual(['Notiz Handy', 'Notiz PC'])
    expect(ratingOf(m, 'Martin', u)).toBe('dislike')
    // Hin- und Rückweg über das Issue-Format
    expect(parseIssueBody(issueBody({ decisions: [], userdata: m })).userdata).toEqual(m)
  })
  describe('Profil (#25)', () => {
    let d = setRating(EMPTY_USERDATA, 'Ich', u, 'like')
    d = setRating(d, 'Ich', w, 'dislike')
    d = addNote(d, w, 'Nur mit Termin', 'Ich')

    it('listet Favoriten, Ausgeblendete und Notizen nur für dieses Profil', () => {
      const own = ownStudios(d, 'Ich', [u, w])
      expect([own.liked, own.hidden, own.noted].map((l) => l.map((s) => s.id))).toEqual([['usc-1'], ['wp-a'], ['wp-a']])
      expect(own.missing).toBe(0)
      expect(ownStudios(d, 'Anna', [u, w])).toEqual({ liked: [], hidden: [], noted: [], missing: 0 })
    })
    it('zählt, was gerade nicht geladen ist, und lässt Zurückgenommenes weg', () => {
      expect(ownStudios(d, 'Ich', [u]).missing).toBe(1)
      const reset = deleteNote(setRating(d, 'Ich', w, null), notesOf(d, w)[0].id, 'Ich')
      expect(ownStudios(reset, 'Ich', [u, w])).toMatchObject({ hidden: [], noted: [], missing: 0 })
      expect(ratingCount(reset, 'Ich')).toBe(1)
    })
    it('nimmt Bewertungen beim Umbenennen mit, auch über den Abgleich hinweg', () => {
      const renamed = mergeUserData(copyRatings(d, 'Ich', 'Martin'), d)
      expect(ratingOf(renamed, 'Martin', u)).toBe('like')
      expect(ratingOf(renamed, 'Martin', w)).toBe('dislike')
      expect(ratingOf(renamed, 'Ich', u)).toBe('like')
      expect(copyRatings(d, 'Neu', 'Martin')).toBe(d)
    })
  })
})
