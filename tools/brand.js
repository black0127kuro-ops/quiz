'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {name, quiz, hayaoshia, dashes} = require('../public/lettering');
const root = path.join(__dirname, '..', 'public');
const emblem = fs.readFileSync(path.join(root, 'signal.svg'), 'utf8')
  .replace(/\r/g, '').replace(/^<svg[^>]*>\n|\n<\/svg>\s*$/g, '');

function lockup(dark) {
  const ink = dark ? '#fff' : '#111e45';
  const accent = dark ? '#ffda42' : '#ed372a';
  const paths = (group, spacing) => group.map((d, i) =>
    '    <path transform="translate(' + i * spacing + ')" d="' + d + '"/>').join('\n');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 692 152">
  <title>${name}</title>
  <g transform="translate(0 4)">
${emblem}
  </g>
  <g transform="translate(174 50) skewX(-10)" fill="${ink}">
${paths(hayaoshia, 104)}
  </g>
  <g transform="translate(365 0) skewX(-10) scale(.44)" fill="${ink}">
${paths(quiz, 107)}
  </g>
  <g fill="${accent}">
    <path d="M177 16H345L342 30H200ZM519 16H690L664 30H516Z"/>
    <path transform="translate(486 50) skewX(-10)" d="${dashes}"/>
  </g>
</svg>\n`;
}

if (require.main === module) {
  for (const dark of [false, true]) {
    fs.writeFileSync(path.join(root, dark ? 'hayaoshia-light.svg' : 'hayaoshia.svg'), lockup(dark));
  }
}
module.exports = lockup;
