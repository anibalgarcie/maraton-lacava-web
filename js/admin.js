document.addEventListener("DOMContentLoaded", () => {
    
    // --- VARIABLES GLOBALES ---
    const KEY_RUNNERS = 'carrera_corredores';
    const KEY_LOCKED  = 'carrera_estado_bloqueo'; 
    const KEY_TIME    = 'carrera_tiempo_acumulado'; 
    const KEY_RUNNING = 'carrera_en_ejecucion'; 
    const KEY_SPEED   = 'carrera_velocidad_actual'; 
    
    // NUEVAS LLAVES
    const KEY_FINISHED = 'carrera_finalizada'; // Bandera de fin
    const KEY_START_TIME = 'carrera_timestamp_inicio'; // Hora real de salida

    const MIN_RUNNERS = 2;

    let timerInterval = null;
    let totalSeconds = 0; 
    let isRunning = false;     
    let isRaceLocked = false; 
    let isRaceFinished = false; // Estado local de finalización
    
    let currentIntervalSpeed = 1000; 

    // DOM
    const elHours = document.getElementById('hours');
    const elMinutes = document.getElementById('minutes');
    const elSeconds = document.getElementById('seconds');
    const elStatus = document.getElementById('status-text');
    const elSpeed = document.getElementById('speed-text');
    const tableBody = document.getElementById('runners-body');
    const notifArea = document.getElementById('notification-area');

    // Botones
    const btnStart = document.getElementById('btn-start');
    const btnPause = document.getElementById('btn-pause');
    const btnReset = document.getElementById('btn-reset');
    
    const btnSpeedReal = document.getElementById('btn-speed-real');
    const btnSpeed10 = document.getElementById('btn-speed-10');
    const btnSpeed100 = document.getElementById('btn-speed-100');

    const btnLoad = document.getElementById('btn-load-data');
    const btnRefresh = document.getElementById('btn-refresh');

    // --- FUNCIONES DEL TIMER ---

    function updateDisplay() {
        const h = Math.floor(totalSeconds / 3600);
        const m = Math.floor((totalSeconds % 3600) / 60);
        const s = totalSeconds % 60;
        elHours.innerText   = h < 10 ? '0' + h : h;
        elMinutes.innerText = m < 10 ? '0' + m : m;
        elSeconds.innerText = s < 10 ? '0' + s : s;
    }

    function tick() {
        // 1. Verificar si Resultados dijo que ya terminó la carrera
        const finishedRemote = localStorage.getItem(KEY_FINISHED) === 'true';
        
        if (finishedRemote) {
            stopTimer();
            isRunning = false;
            isRaceFinished = true;
            saveState();
            elStatus.innerText = "CARRERA FINALIZADA 🏁";
            elStatus.style.color = "#8e44ad"; // Morado de fin
            showNotification("¡Todos los competidores han terminado!");
            return;
        }

        // 2. Si no ha terminado, seguimos contando
        totalSeconds++;
        updateDisplay();
        localStorage.setItem(KEY_TIME, totalSeconds);
    }

    function startTimer() {
        if(timerInterval) clearInterval(timerInterval);
        timerInterval = setInterval(tick, currentIntervalSpeed);
    }

    function stopTimer() {
        if(timerInterval) clearInterval(timerInterval);
        timerInterval = null;
    }

    // --- CAMBIO DE VELOCIDAD ---
    function setSpeed(ms, label) {
        // No permitir cambiar velocidad si ya terminó
        if (isRaceFinished) return; 

        currentIntervalSpeed = ms;
        elSpeed.innerText = label;
        localStorage.setItem(KEY_SPEED, ms);
        
        if(isRunning) {
            stopTimer();
            startTimer();
        }
    }

    // --- LISTENERS ---
    btnSpeedReal.addEventListener('click', () => { setSpeed(1000, "REAL (x1)"); });
    btnSpeed10.addEventListener('click', () => { setSpeed(100, "RÁPIDA (x10)"); });
    btnSpeed100.addEventListener('click', () => { setSpeed(10, "FLASH (x100) 🚀"); });

    // --- CONTROLES PRINCIPALES ---

    btnStart.addEventListener('click', () => {
        if (isRunning || isRaceFinished) return;
        const runners = JSON.parse(localStorage.getItem(KEY_RUNNERS)) || [];
        const activos = runners.filter(r => r.presente).length;

        if (activos < MIN_RUNNERS) {
            showNotification(`⛔ Mínimo ${MIN_RUNNERS} corredores activos.`, "error");
            return; 
        }
        
        // Configuración Inicial
        isRunning = true;
        isRaceLocked = true; 
        isRaceFinished = false;
        
        // Guardamos la HORA DE SALIDA REAL (Timestamp) solo si es el inicio (segundo 0)
        // Si es una reanudación tras pausa, no sobrescribimos el inicio original
        if (totalSeconds === 0) {
            localStorage.setItem(KEY_START_TIME, Date.now()); 
        }
        
        localStorage.setItem(KEY_FINISHED, 'false'); // Resetear bandera de fin
        saveState(); 

        elStatus.innerText = "CORRIENDO";
        elStatus.style.color = "#28a745";
        
        startTimer();
        renderTable(); 
        showNotification("Carrera iniciada");
    });

    btnPause.addEventListener('click', () => {
        if (!isRunning || isRaceFinished) return;
        isRunning = false;
        saveState();
        stopTimer();
        elStatus.innerText = "PAUSADA";
        elStatus.style.color = "#FF3B3B";
        showNotification("Carrera pausada");
    });

    btnReset.addEventListener('click', () => {
        if (!isRaceLocked) return; 

        if(!confirm("¿Resetear carrera? Se guardará en el historial y se reiniciará todo.")) return;

        // --- 1. GUARDAR EN HISTORIAL ANTES DE BORRAR ---
        saveRaceToHistory();

        // --- 2. LOGICA DE RESETEO (Lo que ya tenías) ---
        stopTimer();
        isRunning = false;
        isRaceLocked = false; 
        isRaceFinished = false;
        totalSeconds = 0; 
        
        localStorage.setItem(KEY_TIME, 0);
        localStorage.setItem(KEY_FINISHED, 'false');
        localStorage.removeItem(KEY_START_TIME);
        
        // Limpiamos también la simulación para empezar de cero
        localStorage.removeItem('carrera_simulacion_progreso');

        saveState(); 
        updateDisplay();
        renderTable();
        
        elStatus.innerText = "NO INICIADA";
        elStatus.style.color = "#333";
        showNotification("Carrera guardada en historial y reseteada");
    });

    // --- AGREGA ESTA FUNCIÓN NUEVA AL FINAL DE admin.js ---

    function saveRaceToHistory() {
        // Solo guardamos si el cronómetro avanzó algo
        if (totalSeconds < 10) return; 

        const KEY_HISTORY = 'carrera_historial_data';
        const KEY_SIMULATION = 'carrera_simulacion_progreso'; 

        // 1. Obtener fecha actual
        const now = new Date();
        const fechaStr = now.toLocaleDateString() + ' ' + now.toLocaleTimeString();

        // 2. Obtener datos de la simulación (Resultados finales)
        let simData = JSON.parse(localStorage.getItem(KEY_SIMULATION)) || [];
        
        // Si no hay simulación (raro), intentamos con runners base
        if (simData.length === 0) {
            simData = JSON.parse(localStorage.getItem(KEY_RUNNERS)) || [];
        }

        // 3. Calcular estadísticas
        const totalParticipantes = simData.filter(r => r.presente).length;
        const totalDQ = simData.filter(r => r.estado === 'dq').length;
        const isFinished = localStorage.getItem('carrera_finalizada') === 'true';

        // 4. Calcular Podio (Top 3)
        // Ordenamos por llegada (estado 'fin' y posición)
        const sortedRunners = simData
            .filter(r => r.presente && r.estado === 'fin') // Solo los que terminaron
            .sort((a, b) => a.pos - b.pos) // Ordenar por posición (1, 2, 3...)
            .slice(0, 3); // Tomar los primeros 3

        const podioNames = sortedRunners.map(r => r.nombre);

        // 5. Crear objeto de carrera
        const newRaceRecord = {
            id: Date.now(),
            fecha: fechaStr,
            duracion: document.getElementById('hours').innerText + ":" + 
                      document.getElementById('minutes').innerText + ":" + 
                      document.getElementById('seconds').innerText,
            terminada: isFinished,
            total_participantes: totalParticipantes,
            total_dq: totalDQ,
            podio: podioNames
        };

        // 6. Guardar en Array de Historial
        let history = JSON.parse(localStorage.getItem(KEY_HISTORY)) || [];
        history.push(newRaceRecord);
        localStorage.setItem(KEY_HISTORY, JSON.stringify(history));
    }

    // --- CARGA DE DATOS ---
    const nombresDB = ["Jose", "Maria", "Pedro", "Ana", "Luis", "Carmen", "Carlos", "Elena", "Miguel", "Sofia", "David", "Laura"];
    const apellidosDB = ["Garcia", "Rodriguez", "Hernandez", "Martinez", "Lopez", "Gonzalez", "Perez", "Torres", "Ramirez"];
    const municipiosDB = ["Valencia", "Naguanagua", "San Diego", "Libertador", "Los Guayos"];
    function getRandomItem(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
    function getRandomInt(min, max) { return Math.floor(Math.random() * (max - min + 1)) + min; }

    btnLoad.addEventListener('click', () => {
        if (isRaceLocked) return; 
        let currentRunners = JSON.parse(localStorage.getItem(KEY_RUNNERS)) || [];
        for(let i=0; i<3; i++) { 
            currentRunners.push({
                id: Date.now() + i,
                cedula: Math.floor(10000000 + Math.random() * 90000000).toString(),
                nombre: `${getRandomItem(nombresDB)} ${getRandomItem(apellidosDB)}`,
                municipio: getRandomItem(municipiosDB),
                edad: getRandomInt(12, 80),
                presente: true, 
                tiempo: "00:00:00"
            });
        }
        localStorage.setItem(KEY_RUNNERS, JSON.stringify(currentRunners));
        renderTable();
        showNotification("Corredores agregados");
    });

    // --- GESTIÓN DE ESTADO ---
    function saveState() {
        localStorage.setItem(KEY_RUNNING, isRunning);
        localStorage.setItem(KEY_LOCKED, isRaceLocked);
        // KEY_FINISHED se guarda dinámicamente
        updateButtonsState(); 
    }

    function loadState() {
        const savedTime = localStorage.getItem(KEY_TIME);
        if (savedTime) {
            totalSeconds = parseInt(savedTime, 10);
            updateDisplay();
        }
        
        isRaceLocked = localStorage.getItem(KEY_LOCKED) === 'true';
        isRaceFinished = localStorage.getItem(KEY_FINISHED) === 'true'; // Recuperar si terminó

        // Recuperar velocidad
        const savedSpeed = localStorage.getItem(KEY_SPEED);
        if(savedSpeed) {
            currentIntervalSpeed = parseInt(savedSpeed);
            if(currentIntervalSpeed === 100) elSpeed.innerText = "RÁPIDA (x10)";
            else if(currentIntervalSpeed === 10) elSpeed.innerText = "FLASH (x100) 🚀";
            else elSpeed.innerText = "REAL (x1)";
        }

        const wasRunning = localStorage.getItem(KEY_RUNNING) === 'true';
        
        // Lógica de recuperación de UI
        if (isRaceFinished) {
            elStatus.innerText = "CARRERA FINALIZADA 🏁";
            elStatus.style.color = "#8e44ad";
        } else if (wasRunning) {
            isRunning = true;
            elStatus.innerText = "CORRIENDO (Recuperado)";
            elStatus.style.color = "#28a745";
            startTimer();
        } else if (isRaceLocked) {
            elStatus.innerText = "PAUSADA";
            elStatus.style.color = "#FF3B3B";
        }

        renderTable();
        updateButtonsState(); 
    }

    // --- UX: ESTADOS DE BOTONES ---
    function updateButtonsState() {
        // Estado base (Opacidad y Cursor)
        const setBtn = (btn, enabled) => {
            btn.disabled = !enabled;
            btn.style.opacity = enabled ? "1" : "0.3";
            btn.style.cursor = enabled ? "pointer" : "not-allowed";
            // Filtro gris para que se vea bien apagado
            btn.style.filter = enabled ? "none" : "grayscale(100%)";
        };

        // Si la carrera terminó, TODO apagado menos Reset
        if (isRaceFinished) {
            setBtn(btnStart, false);
            setBtn(btnPause, false);
            setBtn(btnSpeedReal, false);
            setBtn(btnSpeed10, false);
            setBtn(btnSpeed100, false);
            setBtn(btnLoad, false);
            setBtn(btnRefresh, false);
            
            // RESET ES EL ÚNICO ACTIVO
            setBtn(btnReset, true);
            return;
        }

        // Estados normales durante la carrera
        setBtn(btnStart, !isRunning && !isRaceLocked || (!isRunning && isRaceLocked)); // Puede iniciar o reanudar
        // Corrección: Start se deshabilita si ya corre
        if(isRunning) setBtn(btnStart, false);

        setBtn(btnPause, isRunning);
        setBtn(btnReset, isRaceLocked && !isRunning); // Reset solo si está pausada o terminada
        // Permitimos reset si está corriendo? Generalmente mejor pausar primero, pero lo dejaremos flexible si quieres
        if(isRunning) setBtn(btnReset, false);

        // Velocidades activas solo si estamos en modo carrera (locked)
        const canChangeSpeed = isRaceLocked;
        setBtn(btnSpeedReal, canChangeSpeed);
        setBtn(btnSpeed10, canChangeSpeed);
        setBtn(btnSpeed100, canChangeSpeed);

        // Datos solo si NO ha empezado
        setBtn(btnLoad, !isRaceLocked);
        setBtn(btnRefresh, !isRaceLocked);
    }

    function renderTable() {
        const runners = JSON.parse(localStorage.getItem(KEY_RUNNERS)) || [];
        tableBody.innerHTML = ''; 
        if(runners.length === 0) document.getElementById('empty-msg').style.display = 'block';
        else document.getElementById('empty-msg').style.display = 'none';

        const disabledAttr = isRaceLocked ? 'disabled' : '';
        runners.forEach((runner) => {
            const row = document.createElement('tr');
            row.className = 'runner-row'; 
            row.setAttribute('data-id', runner.id); 
            let formattedName = runner.nombre.toUpperCase(); 
            row.innerHTML = `
                <td style="font-weight:bold;">${formattedName}</td>
                <td>${runner.cedula}</td>
                <td>${runner.municipio}</td>
                <td>${runner.edad}</td>
                <td>
                    <input type="checkbox" ${runner.presente ? 'checked' : ''} ${disabledAttr} onchange="togglePresente(${runner.id})">
                </td>
                <td>
                    <button class="btn-delete" ${disabledAttr} onclick="deleteRunner(${runner.id})"><i class="fa-solid fa-xmark"></i></button>
                </td>
            `;
            tableBody.appendChild(row);
        });
    }

    window.deleteRunner = (id) => {
        if (isRaceLocked) return;
        if(!confirm("¿Eliminar?")) return;
        let runners = JSON.parse(localStorage.getItem(KEY_RUNNERS)) || [];
        runners = runners.filter(r => r.id !== id);
        localStorage.setItem(KEY_RUNNERS, JSON.stringify(runners));
        renderTable();
    };
    window.togglePresente = (id) => {
        if (isRaceLocked) return;
        let runners = JSON.parse(localStorage.getItem(KEY_RUNNERS)) || [];
        const idx = runners.findIndex(r => r.id === id);
        if(idx !== -1) {
            runners[idx].presente = !runners[idx].presente;
            localStorage.setItem(KEY_RUNNERS, JSON.stringify(runners));
        }
    };
    
    function showNotification(text, type = 'info') {
        notifArea.innerHTML = '';
        const msg = document.createElement('div');
        msg.className = 'toast-message';
        msg.innerText = text;
        msg.style.backgroundColor = type === 'error' ? "#FF3B3B" : "#28a745"; 
        notifArea.appendChild(msg);
        setTimeout(() => { msg.remove(); }, 2500);
    }

    btnRefresh.addEventListener('click', () => { location.reload(); });
    loadState(); 
});