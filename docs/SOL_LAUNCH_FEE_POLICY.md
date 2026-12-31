# SOL-Launch-Creator-Fee-Policy

Stand: 30.12.2026 · Policy-ID `sol-launch-creator-fee` · Version 1

## Geltungsbereich

Diese Policy gilt ausschließlich für Creator Fees aus dem Solana-Launch über zhield.fun.

| Feld | Wert |
| --- | --- |
| Scope | `sol-launch` |
| Kette | Solana |
| Vermögenswerte | ZEC (Eingang) → USDC (Verteilung) |
| Basis | eligible Creator Fees, netto nach dokumentierten Kosten |
| Quelle | Owner-Entscheidung 2026-12-30, Launch-Konfiguration |

## Allokation

Die Allokation beträgt 20 % Owner, 60 % Handelskapital und 20 % Inferenzbudget.

| Bucket | Anteil |
| --- | ---: |
| Owner | 20 % |
| Handelskapital | 60 % |
| Inferenzbudget | 20 % |

Die Summe beträgt 100 %. Es gibt keinen Operations-Bucket; Betriebskosten werden als dokumentierte Kosten vor dem Split abgezogen, nicht als Anteil.

## Abgrenzung

Die veröffentlichten 20/56/16/8 gelten unverändert für Elysium-Creator-Revenue und werden durch diese Policy weder ersetzt noch migriert.

Diese Policy ist launch-spezifisch. Sie ändert die Elysium-Allokationen nicht, und die Elysium-Allokationen ändern diese Policy nicht. Es findet keine stille Migration von Ökonomie zwischen SOL und Elysium statt.

## Fee-Ströme

Die Handelsgebühr und die Creator Fee sind nicht dasselbe.

- **3 % Handelsgebühr während der Bonding-Kurve.** Aufteilung laut Launch-Oberfläche: 2,70 % Creator, 0,30 % zhield, 0,25 % Raydium. Der Creator-Anteil von 2,70 % ist ein von zhield weitergeleiteter Anteil einer Plattformgebühr im Verhältnis 90/10. Er ist gemeldet, kein On-Chain-Anspruch und kein garantiertes Einkommen.
- **1 % Creator Fee nach der Graduation.** Das ist die einzige on-chain belegbare Creator Fee. Raydiums Creator-Fee-Cap liegt bei 100 bps; 2,70 % können daher keine Raydium-Creator-Fee sein.

Die Launch-Parameter stammen aus der Launch-Oberfläche und sind nicht unabhängig verifiziert. Verifiziert ist die Raydium-Seite: Creator-Fee-Cap 100 bps, Plattformgebühr-Cap 500 bps, Claims auf dem ATA des Creators oder dem `platform_fee_wallet`.

## Offenlegungen

- Prozente sind Anteile an tatsächlich vereinnahmten Beträgen, nicht an der nominalen Handelsgebühr.
- Earmarking ist keine Ausführung, kein Halter-Anspruch und kein Renditeversprechen.
- Die Allokation wird auf das Netto nach dokumentierten Kosten angewandt: Konvertierungsgebühren, Gas und dokumentierte Dienstkosten. Der Rundungsrest bleibt in der Intake-Wallet.
- Jeder Ledger-Eintrag führt `policyId`, `policyVersion` und `scope` mit. Historische Einträge behalten ihre ursprüngliche Policy. Diese Ledger-Bindung ist noch nicht implementiert: Der Verteilungsdienst, der die Einträge schreibt, existiert noch nicht. Die Regel gilt verbindlich für jeden Eintrag, der ab Aktivierung geschrieben wird.

## Wallet-Bindungen

Diese Bindungen sind noch nicht hergestellt: Der Verteilungsdienst existiert noch nicht, und keine Solana-Wallet ist derzeit an einen Bucket gebunden. Für die Aktivierung geplant und dann verbindlich sind drei Solana-Wallets, gebunden an die Buckets Owner, Handelskapital und Inferenzbudget. Jede Bindung führt Ketten-ID, Bucket und maskierte öffentliche Adresse. Vollständige Adressen erscheinen nur, wenn die Publikationspolicy das ausdrücklich freigibt.

## Prüfung

`node check-policy-scope.mjs` prüft, dass keine SOL-Fläche eine Elysium-Creator-Fee-Allokation rendert und dass dieses Dokument die Abgrenzung enthält. `node check-policy-scope.mjs --side elysium --root <Pfad zum Elysium-Repository>` prüft die Gegenrichtung.
