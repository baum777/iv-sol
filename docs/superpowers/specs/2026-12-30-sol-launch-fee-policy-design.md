# SOL-Launch-Creator-Fee-Policy — Abgleich mit dem veröffentlichten Elysium-Vertrag

**Freigegeben am 30.12.2026 · Ort: `baum777/iv-sol`, `docs/superpowers/specs/2026-12-30-sol-launch-fee-policy-design.md`**

## 1. Entscheidung und Geltungsbereich

Der Solana-Launch über zhield.fun verwendet eine **launch-spezifische Creator-Fee-Policy von 20 % Owner / 60 % Handelskapital / 20 % Inferenzbudget**. Sie gilt ausschließlich für Creator Fees aus diesem Launch. Die zuvor veröffentlichte Allokation **20/56/16/8** (Elysium) bleibt unverändert in Kraft und wird nicht migriert.

Dieses Dokument beschreibt den Abgleich zwischen beiden öffentlichen Aussagen auf vier Flächen — öffentliche Dokumentation, Settlement-Logik, Wallet-Bindungen, vertragliche Offenlegungen — sowie eine Invariante, die eine stille Migration technisch verhindert.

Nicht Teil dieses Dokuments: Intake und Konvertierung (ZEC → USDC), der Betrieb der Verteilungsdienste, die Erweiterung des Observatory-Transports, Holder-Yield und Claim, Rolle von D03, Inferenz-Wallet, Wahl des Tickers.

## 2. Befundlage

### 2.1 Veröffentlichte Elysium-Allokation (bleibt unverändert)

| Fläche | Datei | Aussage |
| --- | --- | --- |
| Whitepaper | `docs/WHITEPAPER.md`, Abschnitt „Creator revenue allocation" | Tabelle Developer 20 %, Trading capital 56 %, Intelligence 16 %, Operations 8 %; „The proposed 5% trading fee and 20/56/16/8 creator revenue split are separate target policies." |
| Vertrag | `docs/OBSERVATORY_V2.md` | „actual eligible creator revenue split 20% developer, 56% trading, 16% intelligence, 8% operations" |
| Öffentliche Docs-Seite | `app/docs/page.tsx` | Constitution v3.1; „Percentages of eligible creator revenue; not the nominal trading fee." |
| Reconciliation | `docs/CONSTITUTION_V2_PUBLIC_CONTENT_RECONCILIATION.md` | „Unchanged: allocation constants 20/56/16/8 and 40/10/35/15" |
| Vertragskonstante | `lib/public-v2.ts`, `creatorPolicy` | W00 20, W01 56, W01B 16, W01C 8 |
| Wallet-Bindung | `components/architecture/economic-engine.tsx`, `components/landing/metabolism.tsx`, `public_projection/exporter.py` | „20:80 creator fee split": Developer-Wallet 20 %, Operating-Wallet 80 %, Betriebsanteil intern 70/20/10 |
| Test-Pinning | `tests/e2e/constitution-content.spec.ts` | prüft sichtbare Prozentwerte |

Die beiden Formulierungen sind arithmetisch identisch: 80 % × 70/20/10 ergibt 56/16/8.

### 2.2 SOL-Seite heute

`iv-sol` veröffentlicht keine Creator-Fee-Aussage. Das Panel „Treasury observatory" zeigt 40/5/30/10/15 als „Eligible profit target · Legacy v3.1 reference" mit dem Hinweis „Historical policy reference. Current allocation remains unverified." Es gibt dort weder eine Creator-Fee-Konstante noch einen Wallet-Bindungsdatensatz noch eine Offenlegung zu Creator Fees.

### 2.3 Launch-Parameter: Herkunft und Prüfstatus

| Angabe | Wert | Status |
| --- | --- | --- |
| Handelsgebühr gesamt | 3 % | Nutzerangabe aus dem Launch-Screenshot, nicht unabhängig verifiziert |
| Aufteilung | 2,70 % Creator / 0,30 % zhield / 0,25 % Raydium | Nutzerangabe; passt zu zhields dokumentiertem 90/10-Split |
| Creator Fee nach Graduation | 1 % | Nutzerangabe; liegt auf Raydiums Creator-Fee-Cap von 100 bps |
| Launch-Gebühr | 0,0025 ZEC | Nutzerangabe |
| Start-Marktkapitalisierung | etwa 2 513 USD | Nutzerangabe |
| Graduation | 8 ZEC | Nutzerangabe |

Verifiziert in der Recherche vom 30.12.2026: Die Creator Fee ist ein Feld der `PlatformConfig`, Cap 100 bps seit 2026-12-07; der Plattformgebühr-Cap liegt bei 500 bps; Claims enden auf dem ATA des Creators oder dem `platform_fee_wallet`; eine Aufteilung muss nach dem Eingang laufen; zhield ist nicht im öffentlichen Raydium-Plattformregister (22 Einträge, höchster `fee_rate` 1,75 %).

Folgerung: 2,70 % können keine Raydium-Creator-Fee sein. Sie sind ein weitergeleiteter Anteil einer Plattformgebühr und damit **gemeldet**, nicht on-chain belegt. On-chain belegbar ist der Eingang auf dem Gebühren-Wallet; die 90/10-Weiterleitung ist ein zhieldseitiger Vorgang.

## 3. Geltungsbereich und Konstanten

Jede ökonomische Konstante der SOL-Seite trägt einen Scope:

```
scope:         sol-launch
chain:         solana
assets:        ZEC (Eingang) -> USDC (Verteilung)
basis:         eligible Creator Fees, netto nach dokumentierten Kosten
source:        Owner-Entscheidung 2026-12-30, Launch-Konfiguration
policyId:      sol-launch-creator-fee
policyVersion: 1
```

Konstanten: `owner 20`, `trading 60`, `inference 20`, Summe 100. Es gibt keinen Operations-Bucket; Betriebskosten werden als dokumentierte Kosten vor dem Split abgezogen, nicht als Anteil.

Regeln:

- Ein einziges Policy-Modul `launch-fee-policy.js` im Repository-Stamm, als klassisches Skript vor `/room.js` geladen und über ein globales Objekt bereitgestellt — so wie `/room.js` die Globals aus dem Inline-Skript von `index.html` nutzt. Keine verstreuten Prozentliterale in Komponenten. Das spiegelt die bestehende Elysium-Regel aus `docs/iv-lp-011-checkpoints.md`: „Use frontend policy exports; no independent percentage literals in new component."
- Elysium-Konstanten werden weder importiert noch als Autorität zitiert.
- Jede veröffentlichte Zahl trägt im UI ihre Scope-Beschriftung: „SOL launch policy" oder „Legacy v3.1 reference".

## 4. Öffentliche Dokumentation

### 4.1 Neues Dokument in `iv-sol`

Zielpfad: `docs/SOL_LAUNCH_FEE_POLICY.md`. Das Repository ist bisher flach; `docs/` wird damit neu angelegt. Das Dokument ist öffentlich und wird von der statischen Auslieferung mit ausgeliefert.

Pflichtinhalt:

1. Die Policy 20/60/20 mit Scope, Basis und Quelle.
2. Die ausdrückliche Abgrenzung: Die veröffentlichten 20/56/16/8 gelten unverändert für Elysium-Creator-Revenue; sie werden weder ersetzt noch migriert; die SOL-Policy ist launch-spezifisch.
3. Die beiden Fee-Ströme getrennt: 2,70 % weitergeleiteter Plattformanteil (gemeldet) und 1 % Creator Fee nach Graduation (on-chain).
4. Die Aussage, dass die 3 % Handelsgebühr und die 1 % Creator Fee nicht dasselbe sind.
5. Die Offenlegungen aus Abschnitt 7.
6. Der Hinweis, dass Anteile an tatsächlich vereinnahmten Beträgen gemessen werden, nicht an der nominalen Handelsgebühr.

### 4.2 Panel in `iv-sol`

Die bestehende v3.1-Referenz bleibt unverändert und weiterhin als „Legacy v3.1 reference" gekennzeichnet. Der SOL-Launch-Block ist eine eigene, klar beschriftete Fläche: Markup in `index.html` mit eigener Abschnitts-ID, Rendering in `room.js`. Er zeigt die Policy und, sobald der Transport dafür existiert, vereinnahmte und verteilte Beträge. Solange keine veröffentlichten Belege vorliegen, bleibt die Fläche im Zustand „unavailable"; es wird nichts geschätzt oder erfunden.

Die Policy-Deklaration selbst hängt nicht an der Projektion und muss auch dann sichtbar bleiben, wenn die Projektion fehlt oder nach 300 Sekunden lokal verfällt. Der Client pollt alle 30 Sekunden und verwirft eine veraltete Projektion selbst; der SOL-Block darf dadurch nicht verschwinden.

### 4.3 Zeiger in `-IV`

Ein einziger Satz in `docs/WHITEPAPER.md` unmittelbar unter der Tabelle „Creator revenue allocation", sinngemäß: Diese Allokationen gelten für Elysium-Creator-Revenue; ein separat autorisierter Solana-Launch führt eine eigene, launch-spezifische Creator-Fee-Policy im `iv-sol`-Repository und ändert diese Allokationen nicht.

Keine Zahl wird geändert, keine weitere Datei berührt. Das Test-Pinning in `tests/e2e/constitution-content.spec.ts` prüft sichtbare Prozentwerte und wird durch einen zusätzlichen Satz nicht beeinträchtigt. Diese Änderung ist eine Publikationsänderung und läuft über Branch und Pull Request.

## 5. Settlement-Logik

Der Verteilungsdienst existiert noch nicht. Dieser Abschnitt legt die Regeln fest, die er einhalten muss, und die Felder, die sein Ledger führen muss.

- Gerechnet wird in ganzzahligen USDC-Mikroeinheiten auf das Netto nach dokumentierten Kosten: Konvertierungsgebühren, Gas und dokumentierte Dienstkosten.
- Der Rundungsrest bleibt in der Intake-Wallet und wird nicht zugewiesen.
- Jeder Ledger-Eintrag führt `policyId`, `policyVersion` und `scope` mit. Historische Einträge behalten ihre ursprüngliche Policy. Das entspricht dem Prinzip im Elysium-Vertrag: „historical records retain their original policy" und „actual observed economic evidence is reported separately, never re-interpreted through prospective allocation percentages".
- Kein Codepfad liest Elysium-Konstanten.

## 6. Wallet-Bindungen

- Drei SOL-Wallets, gebunden an die Buckets Owner, Handelskapital und Inferenzbudget. Jede Bindung führt Ketten-ID, Bucket und maskierte öffentliche Adresse.
- Vollständige Adressen erscheinen nur, wenn die Publikationspolicy das ausdrücklich freigibt. Präzedenz aus `docs/SECURITY_BOUNDARY.md`: „addresses are truncated unless the publication policy explicitly opts in".
- Keine Elysium-Wallet-ID (W00, W01, W01B, W01C) in einer SOL-Bindung. Keine SOL-Adresse in einem Elysium-Vertrag; `docs/OBSERVATORY_V2.md` verbietet Solana-Adressen im v2-Vertrag ausdrücklich.
- Die Formulierung „20:80" wird auf der SOL-Seite nicht verwendet: Dort gibt es drei Wallets und keinen Operations-Bucket.

## 7. Vertragliche Offenlegungen

Wortlautlich aufzunehmen:

1. Die 2,70 % sind ein von zhield weitergeleiteter Anteil einer Plattformgebühr im Verhältnis 90/10. Sie sind gemeldet, kein On-Chain-Anspruch und kein garantiertes Einkommen.
2. Raydiums Creator-Fee-Cap liegt bei 100 bps; 2,70 % können daher keine Raydium-Creator-Fee sein.
3. Die 1 % nach Graduation sind die einzige on-chain belegbare Creator Fee.
4. Prozente sind Anteile an tatsächlich vereinnahmten Beträgen, nicht an der nominalen Handelsgebühr.
5. Earmarking ist keine Ausführung, kein Halter-Anspruch und kein Renditeversprechen.
6. Die launch-spezifische Policy ändert die Elysium-Allokationen nicht und umgekehrt.

## 8. Invariante „keine stille Migration"

Ein eigenständig lauffähiges Prüfskript in `iv-sol` bricht ab, wenn

- eine SOL-Fläche eine Elysium-Creator-Fee-Prozentzahl (56, 16 oder 8) rendert oder eine Elysium-Konstante importiert,
- eine Elysium-Fläche eine SOL-Konstante (60 oder 20/60/20) rendert oder importiert,
- ein SOL-Wallet-Bindungsdatensatz eine Elysium-Wallet-ID enthält.

`iv-sol` hat im Hauptstand keine Build-Pipeline. Das Skript läuft deshalb eigenständig, der Aufruf wird dokumentiert. Auf Branch `plan-a-b` existiert eine Testsuite, in die es eingehängt werden kann. Es ersetzt keine inhaltliche Prüfung, sondern verhindert versehentliches Vermischen.

## 9. Abnahme

- Eine Suche über die SOL-Flächen findet keine Elysium-Creator-Fee-Prozentzahl.
- `docs/SOL_LAUNCH_FEE_POLICY.md` enthält die Abgrenzung aus Abschnitt 4.1 Punkt 2 wörtlich.
- Das Policy-Modul exportiert die drei Konstanten mit Scope, `policyId` und `policyVersion`.
- Ein Test-Ledger-Eintrag trägt `policyId`, `policyVersion` und `scope`. (Erst mit dem Verteilungsdienst erfüllbar; dieser ist nicht Teil dieses Teilprojekts.)
- Keine Elysium-Wallet-ID in einer SOL-Bindung; keine SOL-Adresse in einem Elysium-Vertrag.
- Der Diff in `-IV` fügt genau einen Satz hinzu und ändert keine Zahl; das bestehende Test-Pinning bleibt grün.
- Negativprobe: Der Prüfskript-Lauf schlägt fehl, wenn eine der drei Bedingungen aus Abschnitt 8 verletzt wird.

## 10. Lieferform

Schreibzugriff auf beide Repositories ist derzeit nicht möglich: `preflight.py` endet am 30.12.2026 mit Exit 3 (`401 Bad credentials`). Geliefert wird deshalb als Patch gegen den aktuellen Stand von `main`. Sobald ein gültiger Token im Secret-Speicher liegt, werden die Änderungen über Branch und Pull Request eingereicht, mit ausdrücklicher Bestätigung vor dem Push und vor dem Pull Request, getrennt für `iv-sol` und `-IV`.

## 11. Offene Punkte (nicht entschieden)

- SOL-Gewinn-Split (Punkt 3 der Widerspruchsliste)
- Holder-Claim-Mechanismus (Punkt 5)
- Rolle von D03 (Punkt 6)
- Ticker VEIL gegen die Identitätsfamilie „veil — The Order" (Punkt 8)
- Bestätigung der transparenten ZEC-t1-Adresse (Punkt 9)
