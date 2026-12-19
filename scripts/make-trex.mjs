#!/usr/bin/env node
/**
 * Writes a Flight Intel manifest (.trex) that points at the URL where you host the extension.
 * Node.js only – no Python needed.
 *
 *   npm run trex                                  → manifests/FlightIntel-localhost.trex (http://localhost:8765/index.html)
 *   npm run trex -- https://your-site.vercel.app  → manifests/FlightIntel.trex
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = process.argv[2];
let url = arg || 'http://localhost:8765/index.html';
if (!/^https?:\/\//.test(url)) {
  console.error('Please pass a full URL, e.g. https://flight-intel.vercel.app');
  process.exit(1);
}
if (!/\.html?$/.test(url)) url = url.replace(/\/?$/, '/index.html');
if (url.startsWith('http://') && !/^http:\/\/(localhost|127\.0\.0\.1)/.test(url)) {
  console.warn('Warning: Tableau only loads extensions over https (except from localhost).');
}
const local = url.startsWith('http://localhost') || url.startsWith('http://127.0.0.1');
const icon = readFileSync(join(root, 'public', 'icon-70.png')).toString('base64');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

const encoding = (id, name, tip, { role, dataType, max }) => `
    <encoding id="${id}">
      <display-name resource-id="enc_${id}">${name}</display-name>${dataType ? `
      <data-spec>
        <data-type>${dataType}</data-type>
      </data-spec>` : ''}${role ? `
      <role-spec>
        <role-type>${role}</role-type>
      </role-spec>` : ''}
      <fields max-count="${max}"/>
      <tooltip resource-id="tip_${id}">${tip}</tooltip>
    </encoding>`;

const xml = `<?xml version="1.0" encoding="utf-8"?>
<manifest manifest-version="0.1" xmlns="http://www.tableau.com/xml/extension_manifest">
  <worksheet-extension id="com.ojo.flightintel" extension-version="${pkg.version}">
    <default-locale>en_US</default-locale>
    <name resource-id="name"/>
    <description>Flight Intel turns flight data into actionable insights: KPIs, a US route network map, airline rankings, weekly delay trends and the busiest cities, with plain-language tooltips.</description>
    <author name="Ojoswi Basu" email="" organization="Making Data Literacy Accessible to All" website="https://github.com"/>
    <min-api-version>1.11</min-api-version>
    <source-location>
      <url>${url}</url>
    </source-location>
    <icon>${icon}</icon>${encoding('airline', 'Airline', 'Drop Airline Name (or Airline Code).', { role: 'discrete-dimension', max: 1 })}${encoding('route', 'Route', 'Drop Origin City Name first, then Dest City Name.', { role: 'discrete-dimension', max: 2 })}${encoding('date', 'Week', 'Drop Flight Date and set it to the exact-date Week (e.g. Week 5, 2015).', { dataType: 'temporal', max: 1 })}${encoding('measures', 'Measures', 'Drop CNT(Airline Code), SUM(Departure Delay), SUM(Arrival Delay). Optional: CNT(Arrival Delay), SUM(Taxi Out).', { role: 'continuous-measure', max: 5 })}
  </worksheet-extension>
  <resources>
    <resource id="name">
      <text locale="en_US">Flight Intel${local ? ' (localhost)' : ''}</text>
    </resource>
    <resource id="enc_airline"><text locale="en_US">Airline</text></resource>
    <resource id="enc_route"><text locale="en_US">Route</text></resource>
    <resource id="enc_date"><text locale="en_US">Week</text></resource>
    <resource id="enc_measures"><text locale="en_US">Measures</text></resource>
    <resource id="tip_airline"><text locale="en_US">Drop Airline Name (or Airline Code).</text></resource>
    <resource id="tip_route"><text locale="en_US">Drop Origin City Name first, then Dest City Name.</text></resource>
    <resource id="tip_date"><text locale="en_US">Drop Flight Date and set it to the exact-date Week (e.g. Week 5, 2015).</text></resource>
    <resource id="tip_measures"><text locale="en_US">Drop CNT(Airline Code), SUM(Departure Delay), SUM(Arrival Delay). Optional: CNT(Arrival Delay), SUM(Taxi Out).</text></resource>
  </resources>
</manifest>
`;

mkdirSync(join(root, 'manifests'), { recursive: true });
const out = join(root, 'manifests', local ? 'FlightIntel-localhost.trex' : 'FlightIntel.trex');
writeFileSync(out, xml);
console.log(`Wrote ${out}\n  → points to ${url}`);
