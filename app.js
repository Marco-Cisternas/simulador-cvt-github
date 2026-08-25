(() => {
  'use strict';

  const svg = document.getElementById('cvt-svg');
  const powerButton = document.getElementById('power-button');
  const runButton = document.getElementById('run-button');
  const resetButton = document.getElementById('reset-button');
  const modeTabs = Array.from(document.querySelectorAll('.mode-tab'));
  const ratioControl = document.getElementById('ratio-control');
  const rpmControl = document.getElementById('rpm-control');
  const torqueControl = document.getElementById('torque-control');
  const throttleControl = document.getElementById('throttle-control');
  const faultControl = document.getElementById('fault-control');

  const ratioOutput = document.getElementById('ratio-output');
  const rpmOutput = document.getElementById('rpm-output');
  const torqueOutput = document.getElementById('torque-output');
  const throttleOutput = document.getElementById('throttle-output');
  const ratioValue = document.getElementById('ratio-value');
  const ratioKind = document.getElementById('ratio-kind');
  const outputRpmValue = document.getElementById('output-rpm-value');
  const outputTorqueValue = document.getElementById('output-torque-value');
  const primaryRadius = document.getElementById('primary-radius');
  const secondaryRadius = document.getElementById('secondary-radius');
  const efficiencyValue = document.getElementById('efficiency-value');
  const slipValue = document.getElementById('slip-value');
  const vehicleSpeedValue = document.getElementById('vehicle-speed-value');
  const wheelTorqueValue = document.getElementById('wheel-torque-value');
  const systemStatus = document.getElementById('system-status');
  const diagnosticState = document.getElementById('diagnostic-state');
  const actualRatioValue = document.getElementById('actual-ratio-value');
  const pressureValue = document.getElementById('pressure-value');
  const temperatureValue = document.getElementById('temperature-value');
  const diagnosticMessage = document.getElementById('diagnostic-message');

  const modes = {
    launch: { ratio: 2.40, rpm: 2000, torque: 140, throttle: 35, direction: 1 },
    acceleration: { ratio: 1.45, rpm: 3400, torque: 185, throttle: 70, direction: 1 },
    cruise: { ratio: 0.68, rpm: 1800, torque: 85, throttle: 22, direction: 1 },
    reverse: { ratio: 2.05, rpm: 1600, torque: 125, throttle: 25, direction: -1 }
  };

  const faults = {
    none: {
      label: 'Funcionamiento normal',
      state: 'Operación normal',
      status: 'ok',
      efficiency: 0.94,
      slip: 0,
      message: 'La TCM controla las poleas y mantiene la relación solicitada sin deslizamiento apreciable.'
    },
    'low-pressure': {
      label: 'Presión hidráulica baja',
      state: 'Modo degradado',
      status: 'warning',
      efficiency: 0.84,
      slip: 0.12,
      message: 'La fuerza de apriete es insuficiente. La correa puede deslizar, aumentar la temperatura y reducir el torque transmitido.'
    },
    'belt-slip': {
      label: 'Deslizamiento de correa',
      state: 'Deslizamiento excesivo',
      status: 'down',
      efficiency: 0.78,
      slip: 0.18,
      message: 'La velocidad secundaria no coincide con la relación geométrica. Aumenta la temperatura y disminuye el torque útil.'
    },
    'speed-sensor': {
      label: 'Sensor de velocidad sin señal',
      state: 'Modo de emergencia',
      status: 'warning',
      efficiency: 0.88,
      slip: 0.03,
      forcedRatio: 1,
      message: 'Sin la señal de velocidad de entrada, la TCM adopta una relación de respaldo y limita el control continuo.'
    },
    'ratio-solenoid': {
      label: 'Solenoide de relación bloqueado',
      state: 'Relación fija de emergencia',
      status: 'warning',
      efficiency: 0.86,
      slip: 0.05,
      forcedRatio: 1.15,
      message: 'La relación ordenada cambia, pero las poleas permanecen cerca de 1,15:1 por falta de control hidráulico.'
    }
  };

  const state = {
    power: true,
    running: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    mode: 'launch',
    commandedRatio: modes.launch.ratio,
    rpm: modes.launch.rpm,
    torque: modes.launch.torque,
    throttle: modes.launch.throttle,
    direction: modes.launch.direction,
    fault: 'none',
    primaryAngle: 0,
    secondaryAngle: 0,
    outputAngle: 0,
    beltOffset: 0,
    lastTimestamp: performance.now(),
    results: null
  };

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function format(value, digits = 0) {
    return Number(value).toLocaleString('es-CL', {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits
    });
  }

  function currentFault() {
    return faults[state.fault];
  }

  function calculate() {
    const fault = currentFault();
    const actualRatio = fault.forcedRatio || state.commandedRatio;
    const inputRpm = state.power ? state.rpm : 0;
    const inputTorque = state.power ? state.torque : 0;
    const slip = state.power ? fault.slip : 0;
    const efficiency = state.direction < 0 ? fault.efficiency * 0.96 : fault.efficiency;
    const geometricOutputRpm = actualRatio === 0 ? 0 : inputRpm / actualRatio;
    const outputRpm = geometricOutputRpm * (1 - slip) * state.direction;
    const outputTorque = inputTorque * actualRatio * efficiency * (1 - slip);
    const radiusSum = 190;
    const primaryMm = radiusSum / (1 + actualRatio);
    const secondaryMm = radiusSum - primaryMm;
    const finalDrive = 4.1;
    const tireCircumference = Math.PI * 0.65;
    const wheelRpm = outputRpm / finalDrive;
    const vehicleSpeed = wheelRpm * tireCircumference * 60 / 1000;
    const wheelTorque = outputTorque * finalDrive * 0.96;

    let pressure = 5.4 + state.throttle * 0.035 + state.torque * 0.009;
    if (state.fault === 'low-pressure') pressure = 3.2;
    if (state.fault === 'ratio-solenoid') pressure = 4.6;
    if (!state.power) pressure = 0;

    let temperature = 72 + state.throttle * 0.12 + slip * 175;
    if (state.fault === 'belt-slip') temperature += 12;
    if (!state.power) temperature = 30;

    return {
      actualRatio,
      inputRpm,
      inputTorque,
      outputRpm,
      outputTorque,
      primaryMm,
      secondaryMm,
      efficiency,
      slip,
      vehicleSpeed,
      wheelTorque,
      pressure,
      temperature
    };
  }

  function ratioDescription(ratio) {
    if (state.direction < 0) return 'Reducción con salida inversa';
    if (ratio > 1.05) return 'Reducción';
    if (ratio < 0.95) return 'Sobremarcha';
    return 'Relación directa aproximada';
  }

  function beltPath(primaryRadiusPx, secondaryRadiusPx) {
    const x1 = 350;
    const x2 = 730;
    const y = 285;
    return [
      `M ${x1} ${y - primaryRadiusPx}`,
      `C ${x1 + 120} ${y - primaryRadiusPx}, ${x2 - 120} ${y - secondaryRadiusPx}, ${x2} ${y - secondaryRadiusPx}`,
      `A ${secondaryRadiusPx} ${secondaryRadiusPx} 0 0 1 ${x2} ${y + secondaryRadiusPx}`,
      `C ${x2 - 120} ${y + secondaryRadiusPx}, ${x1 + 120} ${y + primaryRadiusPx}, ${x1} ${y + primaryRadiusPx}`,
      `A ${primaryRadiusPx} ${primaryRadiusPx} 0 0 1 ${x1} ${y - primaryRadiusPx}`
    ].join(' ');
  }

  function spokeMarkup(cx, cy, id) {
    return `
      <g id="${id}" transform="rotate(0 ${cx} ${cy})">
        <line class="pulley-spoke" x1="${cx - 68}" y1="${cy}" x2="${cx + 68}" y2="${cy}" />
        <line class="pulley-spoke" x1="${cx}" y1="${cy - 68}" x2="${cx}" y2="${cy + 68}" />
        <line class="pulley-spoke" x1="${cx - 48}" y1="${cy - 48}" x2="${cx + 48}" y2="${cy + 48}" />
        <line class="pulley-spoke" x1="${cx + 48}" y1="${cy - 48}" x2="${cx - 48}" y2="${cy + 48}" />
        <circle class="pulley-hub" cx="${cx}" cy="${cy}" r="18" />
      </g>
    `;
  }

  function faultBanner() {
    if (state.fault === 'none') return '';
    const fault = currentFault();
    return `
      <rect class="fault-banner" x="405" y="516" width="350" height="35" rx="9" />
      <text class="fault-banner-text" x="580" y="539">${fault.label.toUpperCase()}</text>
    `;
  }

  function renderSimulation() {
    const result = state.results;
    const primaryRadiusPx = clamp(result.primaryMm * 0.88, 48, 124);
    const secondaryRadiusPx = clamp(result.secondaryMm * 0.88, 48, 124);
    const belt = beltPath(primaryRadiusPx, secondaryRadiusPx);
    const lowPressure = state.fault === 'low-pressure' || state.fault === 'belt-slip';
    const reverseActive = state.direction < 0;
    const outputArrow = reverseActive ? '← SALIDA' : 'SALIDA →';

    svg.innerHTML = `
      <title id="cvt-svg-title">Transmisión CVT en ${ratioDescription(result.actualRatio).toLowerCase()}</title>
      <desc id="cvt-svg-desc">Radio primario ${format(result.primaryMm)} milímetros, radio secundario ${format(result.secondaryMm)} milímetros y relación real ${format(result.actualRatio, 2)} a uno.</desc>
      <defs>
        <marker id="pressure-arrowhead" markerWidth="9" markerHeight="9" refX="7" refY="3.5" orient="auto">
          <polygon points="0 0, 8 3.5, 0 7" fill="context-stroke" />
        </marker>
      </defs>

      <rect class="machine-box" x="25" y="215" width="140" height="140" rx="16" />
      <text class="machine-title" x="95" y="260">MOTOR</text>
      <text class="machine-subtitle" x="95" y="284">${format(result.inputRpm)} rpm</text>
      <text class="machine-subtitle" x="95" y="304">${format(result.inputTorque)} Nm</text>
      <text class="machine-subtitle" x="95" y="329">${state.power ? 'En funcionamiento' : 'Detenido'}</text>
      <line class="shaft-input" x1="165" y1="285" x2="210" y2="285" />
      <polygon class="flow-arrow" points="190,273 210,285 190,297" />

      <path class="belt-underlay" d="${belt}" />
      <path id="belt-motion" class="belt-path ${result.slip > 0.1 ? 'is-slipping' : ''}" d="${belt}" />

      <circle class="pulley-outer" cx="350" cy="285" r="145" />
      <circle class="pulley-inner" cx="350" cy="285" r="116" />
      <circle class="pitch-circle" cx="350" cy="285" r="${primaryRadiusPx}" />
      ${spokeMarkup(350, 285, 'primary-spin')}

      <circle class="pulley-outer" cx="730" cy="285" r="145" />
      <circle class="pulley-inner" cx="730" cy="285" r="116" />
      <circle class="pitch-circle" cx="730" cy="285" r="${secondaryRadiusPx}" />
      ${spokeMarkup(730, 285, 'secondary-spin')}

      <rect class="value-label-bg" x="270" y="70" width="160" height="46" rx="9" />
      <text class="value-label" x="350" y="90">POLEA PRIMARIA</text>
      <text class="svg-note" x="350" y="107">Radio efectivo ${format(result.primaryMm)} mm</text>
      <rect class="value-label-bg" x="650" y="70" width="160" height="46" rx="9" />
      <text class="value-label" x="730" y="90">POLEA SECUNDARIA</text>
      <text class="svg-note" x="730" y="107">Radio efectivo ${format(result.secondaryMm)} mm</text>

      <path class="pressure-arrow ${lowPressure ? 'is-low' : ''}" d="M 250 475 H 320" />
      <path class="pressure-arrow ${lowPressure ? 'is-low' : ''}" d="M 450 475 H 380" />
      <text class="svg-note" x="350" y="499">Apriete hidráulico</text>
      <path class="pressure-arrow ${lowPressure ? 'is-low' : ''}" d="M 630 475 H 700" />
      <path class="pressure-arrow ${lowPressure ? 'is-low' : ''}" d="M 830 475 H 760" />
      <text class="svg-note" x="730" y="499">Apriete hidráulico</text>

      <line class="shaft-output" x1="875" y1="285" x2="910" y2="285" />
      <rect class="machine-box" x="910" y="220" width="125" height="130" rx="15" />
      <text class="machine-title" x="972" y="258">UNIDAD</text>
      <text class="machine-title" x="972" y="278">INVERSORA</text>
      <text class="machine-subtitle" x="972" y="305">${reverseActive ? 'ACTIVA' : 'Paso directo'}</text>
      <text class="machine-subtitle" x="972" y="327">${reverseActive ? 'Invierte el giro' : 'No invierte'}</text>
      <line class="shaft-output" x1="1035" y1="285" x2="1060" y2="285" />

      <rect class="machine-box" x="1060" y="215" width="115" height="140" rx="16" />
      <text class="machine-title" x="1117" y="260">DIFERENCIAL</text>
      <text class="machine-subtitle" x="1117" y="286">${format(Math.abs(result.outputRpm))} rpm</text>
      <text class="machine-subtitle" x="1117" y="306">${format(result.outputTorque)} Nm</text>
      <text class="direction-label" x="1117" y="332">${outputArrow}</text>

      <rect class="value-label-bg" x="475" y="20" width="210" height="36" rx="9" />
      <text class="value-label" x="580" y="43">i REAL = ${format(result.actualRatio, 2)} : 1</text>
      ${faultBanner()}
    `;

    updateMotionElements();
  }

  function updateMotionElements() {
    const primary = document.getElementById('primary-spin');
    const secondary = document.getElementById('secondary-spin');
    const belt = document.getElementById('belt-motion');
    if (primary) primary.setAttribute('transform', `rotate(${state.primaryAngle} 350 285)`);
    if (secondary) secondary.setAttribute('transform', `rotate(${state.secondaryAngle} 730 285)`);
    if (belt) belt.style.strokeDashoffset = `${state.beltOffset}px`;
  }

  function renderValues() {
    const result = state.results;
    const fault = currentFault();
    const commanded = format(state.commandedRatio, 2);
    const actual = format(result.actualRatio, 2);

    ratioOutput.textContent = `${commanded} : 1`;
    rpmOutput.textContent = `${format(state.rpm)} rpm`;
    torqueOutput.textContent = `${format(state.torque)} Nm`;
    throttleOutput.textContent = `${format(state.throttle)} %`;

    ratioValue.textContent = `${actual} : 1`;
    ratioKind.textContent = ratioDescription(result.actualRatio);
    outputRpmValue.textContent = `${result.outputRpm < 0 ? '−' : ''}${format(Math.abs(result.outputRpm))} rpm`;
    outputTorqueValue.textContent = `${format(result.outputTorque)} Nm`;
    primaryRadius.textContent = `${format(result.primaryMm)} mm`;
    secondaryRadius.textContent = `${format(result.secondaryMm)} mm`;
    efficiencyValue.textContent = `${format(result.efficiency * 100)} %`;
    slipValue.textContent = `${format(result.slip * 100)} %`;
    vehicleSpeedValue.textContent = `${result.vehicleSpeed < 0 ? '−' : ''}${format(Math.abs(result.vehicleSpeed))} km/h`;
    wheelTorqueValue.textContent = `${format(result.wheelTorque)} Nm`;

    if (!state.power) {
      systemStatus.textContent = 'Sistema detenido';
      systemStatus.className = 'status-pill status-off';
      diagnosticState.textContent = 'Sin funcionamiento';
    } else {
      systemStatus.textContent = fault.label;
      systemStatus.className = `status-pill status-${fault.status}`;
      diagnosticState.textContent = fault.state;
    }
    actualRatioValue.textContent = `${actual} : 1${fault.forcedRatio ? ` · ordenada ${commanded} : 1` : ''}`;
    pressureValue.textContent = `${format(result.pressure, 1)} bar`;
    temperatureValue.textContent = `${format(result.temperature)} °C`;
    diagnosticMessage.textContent = state.power
      ? fault.message
      : 'El motor está detenido y no existe flujo de potencia. Las poleas conservan su última posición ordenada.';
  }

  function renderControls() {
    powerButton.textContent = state.power ? 'Motor ON' : 'Motor OFF';
    powerButton.setAttribute('aria-pressed', String(state.power));
    powerButton.classList.toggle('button-primary', state.power);
    runButton.textContent = state.running ? 'Pausar' : 'Reproducir';
    runButton.setAttribute('aria-pressed', String(state.running));
    runButton.disabled = !state.power;
    ratioControl.value = String(state.commandedRatio);
    rpmControl.value = String(state.rpm);
    torqueControl.value = String(state.torque);
    throttleControl.value = String(state.throttle);
    faultControl.value = state.fault;
    modeTabs.forEach((tab) => {
      const selected = tab.dataset.mode === state.mode;
      tab.classList.toggle('is-selected', selected);
      tab.setAttribute('aria-pressed', String(selected));
    });
  }

  function renderAll() {
    state.results = calculate();
    renderControls();
    renderValues();
    renderSimulation();
  }

  modeTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const modeId = tab.dataset.mode;
      const mode = modes[modeId];
      state.mode = modeId;
      state.commandedRatio = mode.ratio;
      state.rpm = mode.rpm;
      state.torque = mode.torque;
      state.throttle = mode.throttle;
      state.direction = mode.direction;
      renderAll();
    });
  });

  ratioControl.addEventListener('input', () => {
    state.commandedRatio = Number(ratioControl.value);
    state.mode = 'custom';
    renderAll();
  });

  rpmControl.addEventListener('input', () => {
    state.rpm = Number(rpmControl.value);
    state.mode = 'custom';
    renderAll();
  });

  torqueControl.addEventListener('input', () => {
    state.torque = Number(torqueControl.value);
    state.mode = 'custom';
    renderAll();
  });

  throttleControl.addEventListener('input', () => {
    state.throttle = Number(throttleControl.value);
    state.mode = 'custom';
    renderAll();
  });

  faultControl.addEventListener('change', () => {
    state.fault = faultControl.value;
    renderAll();
  });

  powerButton.addEventListener('click', () => {
    state.power = !state.power;
    renderAll();
  });

  runButton.addEventListener('click', () => {
    state.running = !state.running;
    state.lastTimestamp = performance.now();
    renderControls();
  });

  resetButton.addEventListener('click', () => {
    const mode = modes.launch;
    state.power = true;
    state.running = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    state.mode = 'launch';
    state.commandedRatio = mode.ratio;
    state.rpm = mode.rpm;
    state.torque = mode.torque;
    state.throttle = mode.throttle;
    state.direction = mode.direction;
    state.fault = 'none';
    state.primaryAngle = 0;
    state.secondaryAngle = 0;
    state.outputAngle = 0;
    state.beltOffset = 0;
    state.lastTimestamp = performance.now();
    renderAll();
  });

  function animate(timestamp) {
    const delta = Math.min(0.05, (timestamp - state.lastTimestamp) / 1000);
    state.lastTimestamp = timestamp;
    if (state.power && state.running && state.results) {
      const inputSpeed = state.results.inputRpm;
      const secondarySpeed = Math.abs(state.results.outputRpm / (1 - state.results.slip || 1));
      state.primaryAngle = (state.primaryAngle + inputSpeed * delta * 0.025) % 360;
      state.secondaryAngle = (state.secondaryAngle + secondarySpeed * delta * 0.025) % 360;
      state.outputAngle = (state.outputAngle + state.results.outputRpm * delta * 0.025) % 360;
      state.beltOffset = (state.beltOffset - inputSpeed * delta * 0.018) % 34;
      updateMotionElements();
    }
    requestAnimationFrame(animate);
  }

  renderAll();
  requestAnimationFrame(animate);
})();
