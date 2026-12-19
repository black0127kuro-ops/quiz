/* The answering desk and practice buzzer use the same illustrated hardware. */
(() => {
  const finishes = {
    default: ['#ff9475', '#ff6049', '#e84632', '#c42321', '#9c191b', '#811729'],
    sos: ['#ffb457', '#ff8035', '#f05323', '#d02e16', '#ab1918', '#75162a'],
    'kasai-button': ['#ff9b8a', '#ff5c53', '#d72a36', '#be1424', '#9c1326', '#690e25'],
    'kasai-panel': ['#ffe57d', '#ffcc46', '#f7aa25', '#e18113', '#bd5718', '#862f17'],
    skull: ['#8c88b3', '#545679', '#323652', '#232542', '#1a1933', '#100f25']
  };
  let serial = 0;

  function symbol(skin) {
    switch (skin) {
      case 'sos':
        return `<g transform="translate(160 103) scale(1 .83)" fill="none" stroke="#fff5dd" stroke-width="8" stroke-linecap="round">
          <path d="M-29 -14C-38 -22 -56 -21 -56 -8C-56 2 -29 -3 -29 9C-29 23 -49 23 -58 14M57 -14C48 -22 30 -21 30 -8C30 2 57 -3 57 9C57 23 37 23 28 14"/>
          <rect x="-14" y="-19" width="28" height="39" rx="14"/></g>
          <path stroke="#fff5dd" stroke-width="5" stroke-linecap="round" d="M111 135h.1M121 135h.1M131 135h.1M141 135h8M156 135h8M171 135h8M189 135h.1M199 135h.1M209 135h.1"/>`;
      case 'kasai-button':
        return `<ellipse cx="160" cy="103" rx="81" ry="43" fill="none" stroke="#fff9e7" stroke-width="4"/>
          <path fill="#fff9e7" d="M161 70C158 84 142 86 145 100C138 99 135 95 134 90C115 113 136 133 160 133C187 133 206 110 181 91C183 99 179 102 176 104C180 91 170 78 161 70Z"/>
          <path fill="#c61f32" d="M160 126C143 126 148 113 155 108C155 113 159 114 159 114C158 107 165 104 166 100C177 115 174 126 160 126Z"/>`;
      case 'kasai-panel':
        return `<g fill="#292b42">
          <path fill-rule="evenodd" d="M155 70Q160 65 165 70L216 126Q220 133 211 134H109Q100 133 104 126ZM160 79L116 126H204Z"/>
          <path d="M154 94Q160 91 166 94L164 112H156Z"/><ellipse cx="160" cy="119" rx="5" ry="3.5"/>
          <path d="M79 90L99 90L90 100L70 100ZM72 106H92L83 116H63ZM226 90H246L255 100H235ZM233 106H253L262 116H242Z"/></g>`;
      case 'skull':
        return `<path fill="#fff4d7" d="M116 101C116 81 135 68 160 68C185 68 204 81 204 101C204 114 197 119 184 121L182 132L171 135V126H165V136H155V126H149V135L138 132L136 121C123 119 116 114 116 101Z"/>
          <path fill="#272c4b" d="M130 94Q145 94 154 103Q152 115 138 111Q127 108 130 94ZM190 94Q175 94 166 103Q168 115 182 111Q193 108 190 94ZM160 109L154 119L166 119Z"/>`;
      default: return '';
    }
  }

  function create(skin = 'default') {
    if (!Object.hasOwn(finishes, skin)) skin = 'default';
    const [light, highlight, face, edge, wall, dark] = finishes[skin];
    const id = 'qb' + (++serial) + '-';
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 320 250');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    svg.classList.add('quiz-buzzer-art');
    const drawing = `
      <defs>
        <linearGradient id="metal">
          <stop stop-color="#1c2742"/><stop offset=".09" stop-color="#495678"/><stop offset=".22" stop-color="#2e3b5c"/>
          <stop offset=".48" stop-color="#17213f"/><stop offset=".76" stop-color="#0f1730"/><stop offset=".93" stop-color="#263454"/><stop offset="1" stop-color="#101930"/>
        </linearGradient>
        <linearGradient id="rim" x2=".3" y2="1">
          <stop stop-color="#647598"/><stop offset=".48" stop-color="#38476a"/><stop offset="1" stop-color="#172445"/>
        </linearGradient>
        <linearGradient id="trim">
          <stop stop-color="#828aa1"/><stop offset=".15" stop-color="#e3ecf7"/><stop offset=".38" stop-color="#9faecc"/>
          <stop offset=".68" stop-color="#657395"/><stop offset=".94" stop-color="#a4b4cb"/><stop offset="1" stop-color="#687c9b"/>
        </linearGradient>
        <linearGradient id="wall">
          <stop stop-color="${dark}"/><stop offset=".12" stop-color="${edge}"/><stop offset=".35" stop-color="${wall}"/>
          <stop offset=".75" stop-color="${dark}"/><stop offset=".95" stop-color="${wall}"/><stop offset="1" stop-color="${dark}"/>
        </linearGradient>
        <radialGradient id="cap" cx=".36" cy=".24" r=".78">
          <stop stop-color="${highlight}"/><stop offset=".40" stop-color="${face}"/><stop offset=".84" stop-color="${face}"/><stop offset=".97" stop-color="${edge}"/><stop offset="1" stop-color="${wall}"/>
        </radialGradient>
        <linearGradient id="sheen" x1=".25" y1="0" x2=".52" y2="1">
          <stop stop-color="#fff" stop-opacity=".8"/><stop offset=".57" stop-color="#fff" stop-opacity=".15"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
        </linearGradient>
        <filter id="soft" x="-.4" y="-.5" width="1.8" height="2"><feGaussianBlur stdDeviation="5"/></filter>
        <clipPath id="socket"><path d="M45 0H275V127A115 61 0 0 1 45 127Z"/></clipPath>
      </defs>
      <ellipse cx="165" cy="190" rx="132" ry="43" fill="#091127" opacity=".26" filter="url(#soft)"/>
      <path d="M16 137V159A144 72 0 0 0 304 159V137Z" fill="#0b1329"/>
      <path d="M16 133V153A144 72 0 0 0 304 153V133Z" fill="url(#metal)"/>
      <path d="M17 147A143 72 0 0 0 303 147" fill="none" stroke="#07122a" stroke-width="2"/>
      <path d="M21 145A139 67 0 0 0 299 145" fill="none" stroke="url(#trim)" stroke-width="2"/>
      <ellipse cx="160" cy="134" rx="144" ry="72" fill="url(#rim)" stroke="#101a34" stroke-width="1.2"/>
      <path d="M17 135C14 97 82 62 160 63C241 63 303 95 303 135" stroke="#8290ae" fill="none" stroke-width="2"/>
      <ellipse cx="160" cy="135" rx="130" ry="63" fill="#0b1530" stroke="#687999" stroke-width="1.4"/>
      <ellipse cx="160" cy="135" rx="122" ry="57" fill="#080e21" stroke="#040c22" stroke-width="4"/>
      <g clip-path="url(#socket)"><g class="buzzer-key">
        <path d="M45 102V127A115 61 0 0 0 275 127V102Z" fill="url(#wall)"/>
        <path d="M46 112A114 63 0 0 0 274 112" fill="none" stroke="${dark}" stroke-width="1.5"/>
        <path d="M47 116A113 63 0 0 0 273 116" fill="none" stroke="${light}" stroke-opacity=".28" stroke-width="1.4"/>
        <path d="M45 103C45 58 94 23 160 23C226 23 275 58 275 103C275 139 225 168 160 168C95 168 45 139 45 103Z" fill="url(#cap)" stroke="${edge}" stroke-width="1.3"/>
        <path d="M50 95C60 44 111 27 160 27C209 27 247 45 263 71" fill="none" stroke="${light}" stroke-width="3" stroke-linecap="round"/>
        <path d="M60 86C74 47 121 30 167 32C197 34 225 42 241 58C203 45 169 44 133 56C103 66 84 87 78 103Q58 103 60 86Z" fill="url(#sheen)"/>
        <path d="M80 63Q97 46 121 41" stroke="white" stroke-opacity=".77" stroke-width="6" stroke-linecap="round" fill="none"/>
        <path d="M129 39L137 38" stroke="white" stroke-opacity=".72" stroke-width="5" stroke-linecap="round"/>
        <path d="M68 135C105 165 191 175 245 138" stroke="${light}" stroke-width="1.6" stroke-linecap="round" opacity=".65" fill="none"/>
        ${symbol(skin)}
      </g></g>
      <g fill="#9aa7bd" stroke="#101b33" stroke-width="1.1">
        <ellipse cx="34" cy="147" rx="4" ry="2.5"/><ellipse cx="286" cy="147" rx="4" ry="2.5"/>
      </g>
      <path d="M32 148L36 146M284 146L288 148" stroke="#17223c" stroke-width="1.3"/>
      <g class="buzzer-lamp">
        <rect x="145" y="211" width="30" height="9" rx="4.5" fill="#080f25"/>
        <rect x="148" y="213" width="24" height="4" rx="2" fill="var(--buzzer-light,#ffdc64)"/>
      </g>`;
    svg.innerHTML = drawing.replaceAll('id="', 'id="' + id).replaceAll('url(#', 'url(#' + id);
    return svg;
  }
  const BUZZ_SKINS = [
    { id: 'default', label: '標準' },
    { id: 'sos', label: 'SOS' },
    { id: 'kasai-button', label: 'ファイア' },
    { id: 'kasai-panel', label: '警告灯' },
    { id: 'skull', label: 'ドクロ' }
  ];
  window.QuizBuzzerArt = { create, skins: BUZZ_SKINS };
})();
