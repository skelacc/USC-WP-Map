import { Fold, SettingsGroup } from './SettingsList'

/** „Gut zu wissen“: was man vor einem Besuch wissen muss, steht offen da, der Rest auf Tipp. */
export function NotesPanel() {
  return (
    <>
      <SettingsGroup title="Vor dem Besuch">
        <Fold title="Limits gelten für private Mitgliedschaften" open>
          <p>
            Stufen, Besuche und Limits (z. B. „Massage: M 0, L 1×/Monat“) sind die Werte von Urban Sports Club für private Mitgliedschaften. Bei einer
            Firmenmitgliedschaft können sie abweichen. Maßgeblich ist die App des Anbieters.
          </p>
        </Fold>
        <Fold title="Außerhalb von Berlin und Brandenburg nur Wellpass" open>
          <p>Dort steht überall „Nur Wellpass“, auch wenn ein Studio bei USC ist. Der Filter „Beide“ zeigt dort nichts, bitte „Nur Wellpass“ einschalten.</p>
        </Fold>
      </SettingsGroup>
      <SettingsGroup title="Begriffe">
        <Fold title="Was bedeutet „Plus“?">
          <p>Angebote, die bei USC nur mit Plus-Check-in gehen, in der Regel ab L. Sie sind ausgeblendet, bis du den Filter „Plus“ einschaltest.</p>
        </Fold>
        <Fold title="Warum fehlt eine Aktivität?">
          <p>
            Der Filter zeigt nur Studios, in denen du die Aktivität mit deiner Stufe buchen kannst. Ein Studio kann ab M gehen, die Massage dort erst ab L. Die
            Details zeigen das je Aktivität.
          </p>
        </Fold>
        <Fold title="Was heißt „Ähnlich wie …“?">
          <p>
            Gleiche Studios beider Anbieter werden automatisch und vorsichtig zusammengeführt. Unsichere Fälle bleiben getrennt, bis du unter „Doppelte Studios“
            entscheidest. Auf andere Geräte kommt deine Entscheidung über „Geräte abgleichen“.
          </p>
        </Fold>
      </SettingsGroup>
    </>
  )
}
