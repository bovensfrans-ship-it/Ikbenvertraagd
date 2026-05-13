# 🚆 ikbenvertraagd.nl

Treinvertragingen op jouw route — NS, Arriva, Keolis, Connexxion en Syntus.
Kans op vertraging vandaag, historische statistieken, en direct delen via
WhatsApp, Mail, X, LinkedIn, Telegram of als PNG met QR-code.

---

## 🚀 Live zetten (gratis, ~15 minuten)

### Stap 1 — Domein kopen
Ga naar porkbun.com en koop ikbenvertraagd.nl (~€9/jaar)

### Stap 2 — GitHub account
Ga naar github.com → Sign up (gratis)
Maak een nieuwe repository aan: github.com/new
Naam: ikbenvertraagd
Klik: Create repository

### Stap 3 — Bestanden uploaden
Klik op "uploading an existing file"
Sleep deze bestanden erin:
  - server.js
  - package.json
  - railway.json
  - de map public/ met index.html
Klik: Commit changes

### Stap 4 — Deployen op Railway
Ga naar railway.app
Klik: Login with GitHub
Klik: New Project → Deploy from GitHub repo
Kies: ikbenvertraagd
Railway start automatisch de build

### Stap 5 — NS API key toevoegen
In Railway → jouw project → Variables
Voeg toe:
  Name:  NS_API_KEY
  Value: ad26baf3bca545d5a038f1627001672f
Klik: Add
Railway herstart automatisch

### Stap 6 — Domein koppelen
In Railway → Settings → Domains → Custom Domain
Vul in: ikbenvertraagd.nl
Railway geeft je een CNAME waarde, bijv:
  ikbenvertraagd.up.railway.app

Ga naar Porkbun → je domein → DNS
Voeg toe:
  Type:   CNAME
  Host:   @
  Answer: ikbenvertraagd.up.railway.app
Wacht 5-15 minuten

### Stap 7 — Klaar! 🎉
Je app draait live op ikbenvertraagd.nl

---

## 💰 Google AdSense instellen

Ga naar adsense.google.com
Maak een account aan met je Google-account
Voer in: ikbenvertraagd.nl
Google keurt je site goed (1-14 dagen)

Daarna krijg je:
  Publisher ID:  ca-pub-1234567890123456
  Slot ID 1:     bijv. 1111111111
  Slot ID 2:     bijv. 2222222222

Open public/index.html
Zoek op: ca-pub-XXXXXXXXXXXXXXXX  (staat er 3x)
Vervang met jouw Publisher ID

Zoek op: data-ad-slot="1111111111"
Vervang met jouw eerste slot ID

Zoek op: data-ad-slot="2222222222"
Vervang met jouw tweede slot ID

Upload het gewijzigde index.html opnieuw naar GitHub
Railway deployt automatisch de nieuwe versie

---

## 📱 Wat de app doet

Zoeken:
  Vul vertrek- en aankomststation in (naam of code)
  Kies datum en optioneel tijdrange
  App detecteert automatisch de juiste aanbieder
  (NS, Arriva, Keolis, Connexxion of Syntus)

Statistieken:
  Kans op vertraging vandaag (%)
  Op tijd percentage afgelopen 2 maanden
  Gemiddelde vertraging in minuten
  Slechtste dag van de week
  Slechtste uur van de dag
  Grafiek per dag en per uur

Delen:
  WhatsApp  → opent app, jij kiest naar wie
  Mail      → opent mailapp met tekst klaar
  X         → tweet met klikbare link
  LinkedIn  → post met preview-kaart
  Telegram  → opent app, jij kiest naar wie
  Kopieer   → plak zelf waar je wil
  PNG       → plaatje met QR-code voor Instagram etc.

---

## 🔧 Lokaal testen

npm install
NS_API_KEY=jouw_key_hier node server.js
Open: http://localhost:3000

---

## 🔑 API key vernieuwen

Als je de key wil vervangen:
  Ga naar apiportal.ns.nl → Profiel → Regenerate
  Ga naar Railway → Variables → NS_API_KEY → bewerken
  Plak de nieuwe key → Save
  Railway herstart automatisch

---

## 📡 Hoe het werkt

Browser → ikbenvertraagd.nl → Railway server → NS API
                                             → rijdendetreinen.nl

De server staat tussen browser en API omdat browsers
zelf geen API keys mogen meesturen (CORS beveiliging).
Statistieken komen uit de gratis open data CSV bestanden
van rijdendetreinen.nl — alle aanbieders zitten daarin.

---

Bronnen:
  NS Disruptions API  apiportal.ns.nl
  Open data           rijdendetreinen.nl/open-data
  Licentie            Creative Commons Attribution 4.0
