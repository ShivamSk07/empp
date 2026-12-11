(function () {
    'use strict';

    /* ---------------------------------------------------------
       1. SESSION & STATE
       --------------------------------------------------------- */
    var SESSION_KEY = 'vforever_portal_session_v9';
    var activeCID = null;
    var activeCandidate = null;
    var activeTab = 'journey';
    var selectedParamIdx = 0;
    var round2SlotsState = { availableSlots: [], myBookedSlot: null };
    var candidateTickets = [];
    var supportFormType = 'query';
    var supportCategory = 'Scheduling';
    var growthFilter = 'all';

    var drillSecondsLeft = 15 * 60;
    var drillTimerRunning = false;
    var drillTimerInterval = null;
    var sysCheckResult = null;

    var quizIndex = 0;
    var quizScore = 0;
    var quizAnswered = false;
    var quizSelected = null;

    var adminToken = null;
    var adminOverview = { candidates: [], slots: [], tickets: [], portalSettings: {}, pmAlerts: [] };
    var pendingPmAlerts = [];
    var adminTicketFilter = 'all';
    var adminSubTab = 'candidates';
    var adminSearchQuery = '';
    var portalSettings = {
        brandName: 'Vforever',
        portalTitle: 'Candidate Portal',
        loginTitle: 'Sign in to your workspace',
        loginSubtitle: 'Enter your assigned Candidate ID and password to continue.',
        announcementBanner: '',
        round2Instructions: '',
        supportNote: '',
        footerNote: ''
    };

    var toastTimer = null;
    var countdownInterval = null;
    var isRagGenerating = false;

    var QUIZ_BANK = [
        {
            q: 'In JavaScript Event Loop, what executes immediately after the synchronous Call Stack empties?',
            opts: ['setTimeout callbacks', 'All queued Microtasks (Promise.then)', 'requestAnimationFrame', 'DOM click listeners'],
            ans: 1,
            exp: 'Microtasks (Promise.then, queueMicrotask) always drain completely before the next Macrotask (setTimeout).'
        },
        {
            q: 'In React, what defines a Controlled Component input?',
            opts: ['Using document.getElementById', 'Binding value={state} and updating via onChange', 'Using defaultValue only', 'Storing form data in localStorage'],
            ans: 1,
            exp: 'Controlled inputs keep React state as the single source of truth via value and onChange.'
        },
        {
            q: 'In Express.js middleware (req, res, next), what happens if you forget to call next() without sending a response?',
            opts: ['Express auto-completes the request', 'The request hangs indefinitely', 'It jumps to error handler', 'It restarts the server'],
            ans: 1,
            exp: 'Every middleware must either end the response (res.send/json) or pass control with next().'
        },
        {
            q: 'Which ES module pattern enables bundlers like Vite/Webpack to perform Tree Shaking?',
            opts: ['CommonJS require()', 'Static named ES imports/exports', 'Dynamic eval()', 'Global window properties'],
            ans: 1,
            exp: 'Static ES6 import/export syntax allows bundlers to analyze and strip unused dead code.'
        },
        {
            q: 'When should you prefer a relational SQL database (like PostgreSQL) over NoSQL?',
            opts: ['Unstructured log dumps', 'Strict schemas, relational joins, and ACID transactions', 'Simple key-value cache', 'Client-side state'],
            ans: 1,
            exp: 'SQL databases excel at relational integrity, complex joins, and ACID-compliant transactions.'
        }
    ];

    /* ---------------------------------------------------------
       2. API & PERSISTENCE HELPERS
       --------------------------------------------------------- */
    async function apiJson(url, options) {
        var opts = options || {};
        opts.headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
        var res = await fetch(url, opts);
        var data = await res.json().catch(function () { return {}; });
        if (!res.ok) {
            var err = new Error(data.message || data.error || 'Request failed');
            err.code = data.error;
            err.status = res.status;
            throw err;
        }
        return data;
    }

    function saveCandidateRecord(submitForReview) {
        if (!activeCID || !activeCandidate) return Promise.resolve();
        return apiJson('/api/candidate/' + encodeURIComponent(activeCID), {
            method: 'PUT',
            body: JSON.stringify({
                fullName: activeCandidate.fullName,
                email: activeCandidate.email,
                phone: activeCandidate.phone,
                city: activeCandidate.city,
                github: activeCandidate.github,
                linkedin: activeCandidate.linkedin,
                portfolio: activeCandidate.portfolio,
                bio: activeCandidate.bio,
                skills: activeCandidate.skills,
                readiness: activeCandidate.readiness,
                avatarDataUrl: activeCandidate.avatarDataUrl || '',
                envChecklist: activeCandidate.envChecklist,
                availabilityPref: activeCandidate.availabilityPref,
                availabilityLog: activeCandidate.availabilityLog,
                completedModules: activeCandidate.completedModules,
                simState: activeCandidate.simState,
                documents: activeCandidate.documents || {},
                chatHistory: (activeCandidate.chatHistory || []).slice(-30),
                submitForReview: Boolean(submitForReview)
            })
        }).then(function (res) {
            if (res && res.candidate) {
                activeCandidate = res.candidate;
            }
        }).catch(function () {
            showToast('Could not sync to database.');
        });
    }

    async function refreshCandidateData() {
        if (!activeCID) return;
        try {
            var [candRes, slotsRes, ticketsRes] = await Promise.all([
                apiJson('/api/candidate/' + encodeURIComponent(activeCID)),
                apiJson('/api/slots?cid=' + encodeURIComponent(activeCID)),
                apiJson('/api/tickets?cid=' + encodeURIComponent(activeCID))
            ]);
            if (candRes && candRes.candidate) activeCandidate = candRes.candidate;
            if (slotsRes) round2SlotsState = slotsRes;
            if (ticketsRes && Array.isArray(ticketsRes.tickets)) candidateTickets = ticketsRes.tickets;
            updateAlertBadge();
        } catch (e) {}
    }

    /* ---------------------------------------------------------
       3. UTILITIES & TIMERS
       --------------------------------------------------------- */
    function escapeHtml(str) {
        return String(str == null ? '' : str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function getInitials(name) {
        return String(name || 'VF').trim().split(/\s+/).slice(0, 2).map(function (w) { return w[0] ? w[0].toUpperCase() : ''; }).join('');
    }

    function showToast(message) {
        var container = document.getElementById('toastContainer');
        var msgEl = document.getElementById('toastMessage');
        if (!container || !msgEl) return;
        msgEl.textContent = message;
        container.classList.remove('toast-hidden');
        container.classList.add('toast-visible');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function () {
            container.classList.remove('toast-visible');
            container.classList.add('toast-hidden');
        }, 2500);
    }

    function copySupportEmail() {
        try {
            var ta = document.createElement('textarea');
            ta.value = 'hiring@vforever.in';
            ta.setAttribute('readonly', '');
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            document.body.removeChild(ta);
            showToast('Copied hiring@vforever.in');
        } catch (e) {
            showToast('Email: hiring@vforever.in');
        }
    }

    function pad2(n) { return n < 10 ? '0' + n : String(n); }

    function getDeadlineParts(deadlineIso) {
        var target = new Date(deadlineIso || '2026-12-14T23:59:59+05:30').getTime();
        var diff = target - Date.now();
        if (diff <= 0) return { expired: true, formatted: '00d : 00h : 00m : 00s' };
        var days = Math.floor(diff / 86400000);
        var hours = Math.floor((diff / 3600000) % 24);
        var minutes = Math.floor((diff / 60000) % 60);
        var seconds = Math.floor((diff / 1000) % 60);
        return { expired: false, formatted: pad2(days) + 'd : ' + pad2(hours) + 'h : ' + pad2(minutes) + 'm : ' + pad2(seconds) + 's' };
    }

    function startCountdownTicker() {
        if (countdownInterval) clearInterval(countdownInterval);
        function tick() {
            if (!activeCandidate) return;
            var parts = getDeadlineParts(activeCandidate.round2DeadlineAt);
            document.querySelectorAll('.live-countdown-timer').forEach(function (el) {
                el.textContent = parts.expired ? 'Deadline Reached' : parts.formatted;
            });
        }
        tick();
        countdownInterval = setInterval(tick, 1000);
    }

    function getProfileCompleteness(c) {
        var docs = c.documents || {};
        var checks = [
            { label: 'Full Name', ok: Boolean((c.fullName || '').trim()) },
            { label: 'Email', ok: Boolean((c.email || '').trim()) },
            { label: 'Phone', ok: Boolean((c.phone || '').trim()) },
            { label: 'City', ok: Boolean((c.city || '').trim()) },
            { label: 'GitHub URL', ok: Boolean((c.github || '').trim()) },
            { label: 'LinkedIn URL', ok: Boolean((c.linkedin || '').trim()) },
            { label: 'Portfolio URL', ok: Boolean((c.portfolio || '').trim()) },
            { label: 'Resume Link', ok: Boolean((docs.resumeUrl || '').trim()) },
            { label: 'Bio', ok: Boolean((c.bio || '').trim()) },
            { label: 'Skills', ok: Array.isArray(c.skills) && c.skills.length > 0 }
        ];
        var done = checks.filter(function (x) { return x.ok; }).length;
        var missing = checks.filter(function (x) { return !x.ok; }).map(function (x) { return x.label; });
        return { isComplete: missing.length === 0, missing: missing, pct: Math.round((done / checks.length) * 100) };
    }

    function getStatusBadgeClass(status) {
        var s = String(status || '').toLowerCase();
        if (s === 'cleared' || s === 'selected' || s === 'scheduled' || s === 'resolved' || s === 'offered' || s === 'verified') {
            return 'bg-emerald-50 text-emerald-700 border-emerald-200';
        }
        if (s === 'yet to schedule' || s === 'in_progress' || s === 'in progress' || s === 'open' || s === 'under review' || s === 'pending review') {
            return 'bg-amber-50 text-amber-700 border-amber-200';
        }
        if (s === 'rejected' || s === 'expired' || s === 'not selected' || s === 're-upload needed') {
            return 'bg-red-50 text-red-700 border-red-200';
        }
        return 'bg-neutral-100 text-neutral-600 border-neutral-200';
    }

    function updateAlertBadge() {
        var badge = document.getElementById('headerAlertCount');
        if (!badge || !activeCandidate) return;
        var comp = getProfileCompleteness(activeCandidate);
        var count = 0;
        if (!round2SlotsState.myBookedSlot) count++;
        if (!comp.isComplete) count++;
        if (candidateTickets.some(function (t) { return Boolean(t.adminReply); })) count++;
        if (count > 0) {
            badge.textContent = String(count);
            badge.classList.remove('hidden');
        } else {
            badge.classList.add('hidden');
        }
    }

    function downloadSlotIcs(slot) {
        if (!slot) return;
        var dt = String(slot.slotDate || '2026-12-12').replace(/-/g, '');
        var ics = [
            'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Vforever//Talent//EN', 'BEGIN:VEVENT',
            'UID:vforever-r2-' + slot.id + '@vforever.in',
            'DTSTAMP:' + dt + 'T090000Z', 'DTSTART:' + dt + 'T060000Z', 'DTEND:' + dt + 'T070000Z',
            'SUMMARY:Vforever Round 2 Live Hands-On Assessment',
            'DESCRIPTION:Panel: ' + (slot.interviewer || 'Vforever Tech Panel') + (slot.meetingLink ? '\\nMeeting: ' + slot.meetingLink : ''),
            'LOCATION:' + (slot.meetingLink || 'Online Screen-Share'),
            'END:VEVENT', 'END:VCALENDAR'
        ].join('\r\n');
        var blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = 'vforever-round2-interview.ics';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        showToast('Calendar invite downloaded.');
    }

    /* ---------------------------------------------------------
       4. COMMAND PALETTE (CTRL+K)
       --------------------------------------------------------- */
    var COMMANDS = [
        { title: 'Go to Home Overview', hint: 'Dashboard & pipeline', run: function () { switchTab('journey'); } },
        { title: 'Open Assessment Inspector', hint: 'Tri-source evaluation & PDF', run: function () { switchTab('report'); } },
        { title: 'Open Interview Hub', hint: 'Book Round 2 slot & System Check', run: function () { switchTab('round2'); } },
        { title: 'Open Prep Studio', hint: 'Simulator, Quiz, Scratchpad & Drills', run: function () { switchTab('growth'); } },
        { title: 'Open Vault & Profile', hint: 'Resume, College ID & Portfolio', run: function () { switchTab('profile'); } },
        { title: 'Open Help Desk', hint: 'Raise Query or Complaint', run: function () { switchTab('support'); } },
        { title: 'View Action Reminders', hint: 'Profile & 12-day deadline alerts', run: function () { openAlertModal(); } },
        { title: 'Ask Vforever Assistant', hint: 'Grounded Q&A drawer', run: function () { openRagDrawer(); } },
        { title: 'Copy Support Email', hint: 'hiring@vforever.in', run: function () { copySupportEmail(); } }
    ];

    function openCmdPalette() {
        if (!activeCandidate) return;
        var modal = document.getElementById('cmdPaletteModal');
        var inp = document.getElementById('cmdSearchInput');
        if (!modal || !inp) return;
        modal.style.display = 'flex';
        inp.value = '';
        renderCmdResults('');
        setTimeout(function () { inp.focus(); }, 30);
    }

    function closeCmdPalette() {
        var modal = document.getElementById('cmdPaletteModal');
        if (modal) modal.style.display = 'none';
    }

    function renderCmdResults(q) {
        var list = document.getElementById('cmdResultsList');
        if (!list) return;
        var term = q.trim().toLowerCase();
        var items = COMMANDS.filter(function (c) {
            return !term || c.title.toLowerCase().indexOf(term) !== -1 || c.hint.toLowerCase().indexOf(term) !== -1;
        });
        list.innerHTML = items.length
            ? items.map(function (c, i) {
                return '<button type="button" data-cmd-idx="' + i + '" class="cmd-item-btn w-full px-4 py-2.5 text-left hover:bg-canvas flex items-center justify-between gap-3 cursor-pointer">' +
                    '<span class="text-xs font-medium text-ink">' + escapeHtml(c.title) + '</span>' +
                    '<span class="text-[11px] text-muted">' + escapeHtml(c.hint) + '</span>' +
                '</button>';
            }).join('')
            : '<div class="px-4 py-4 text-xs text-muted text-center">No matching commands.</div>';

        list.querySelectorAll('.cmd-item-btn').forEach(function (btn, idx) {
            btn.addEventListener('click', function () {
                closeCmdPalette();
                items[idx].run();
            });
        });
    }

    /* ---------------------------------------------------------
       5. POPUP ALERT MODAL
       --------------------------------------------------------- */
    function openAlertModal() {
        if (!activeCandidate) return;
        var modal = document.getElementById('alertPopupModal');
        var body = document.getElementById('alertModalBody');
        if (!modal || !body) return;

        var c = activeCandidate;
        var comp = getProfileCompleteness(c);
        var parts = getDeadlineParts(c.round2DeadlineAt);
        var repliedTickets = candidateTickets.filter(function (t) { return Boolean(t.adminReply); });

        var html =
            '<div class="p-4 rounded-lg border border-line bg-canvas space-y-2.5">' +
                '<div class="flex items-center justify-between gap-2">' +
                    '<span class="text-[11px] font-semibold text-ink">Round 2 Window (12 Days from 2 Dec)</span>' +
                    '<span class="text-[10px] font-medium px-2 py-0.5 rounded border ' + getStatusBadgeClass(c.round2Status) + '">' + escapeHtml(c.round2Status) + '</span>' +
                '</div>' +
                '<p class="text-xs text-muted leading-relaxed">' +
                    (round2SlotsState.myBookedSlot
                        ? 'Your Round 2 session is scheduled for <strong class="text-ink">' + escapeHtml(round2SlotsState.myBookedSlot.slotLabel) + '</strong> (' + escapeHtml(round2SlotsState.myBookedSlot.timeWindow) + ').'
                        : 'Round 1 cleared on 2 Dec 2026. Schedule your Round 2 slot before 14 Dec 2026.') +
                '</p>' +
                '<div class="flex items-center justify-between bg-white border border-line rounded-md px-3 py-2">' +
                    '<span class="text-[11px] text-muted">Time remaining</span>' +
                    '<span class="live-countdown-timer text-xs font-semibold tabular-nums text-ink">' + escapeHtml(parts.formatted) + '</span>' +
                '</div>' +
                (!round2SlotsState.myBookedSlot ? '<button type="button" id="alertGoRound2Btn" class="w-full py-2 px-3 rounded-lg bg-ink hover:bg-neutral-800 text-white text-xs font-medium cursor-pointer">Open Interview Hub</button>' : '') +
            '</div>' +

            '<div class="p-4 rounded-lg border border-line bg-canvas space-y-2">' +
                '<div class="flex items-center justify-between gap-2">' +
                    '<span class="text-[11px] font-semibold text-ink">Vault &amp; Profile Completeness</span>' +
                    '<span class="text-xs font-semibold tabular-nums text-ink">' + comp.pct + '%</span>' +
                '</div>' +
                (comp.isComplete
                    ? '<p class="text-xs text-emerald-700">Your profile and documents are 100% complete.</p>'
                    : '<p class="text-xs text-muted leading-relaxed">Missing: <strong class="text-ink">' + escapeHtml(comp.missing.join(', ')) + '</strong>.</p>' +
                      '<button type="button" id="alertGoProfileBtn" class="w-full py-2 px-3 rounded-lg bg-white hover:bg-neutral-50 border border-line text-xs font-medium text-ink cursor-pointer">Complete Vault &amp; Profile</button>') +
            '</div>';

        if (repliedTickets.length > 0) {
            html +=
                '<div class="p-4 rounded-lg border border-line bg-canvas space-y-2">' +
                    '<div class="text-[11px] font-semibold text-ink">Hiring Team Updates (' + repliedTickets.length + ')</div>' +
                    '<p class="text-xs text-muted">Response received for: <strong class="text-ink">' + escapeHtml(repliedTickets[0].subject) + '</strong></p>' +
                    '<button type="button" id="alertGoSupportBtn" class="w-full py-2 px-3 rounded-lg bg-ink hover:bg-neutral-800 text-white text-xs font-medium cursor-pointer">Open Help Desk</button>' +
                '</div>';
        }

        body.innerHTML = html;
        modal.style.display = 'flex';

        var r2Btn = document.getElementById('alertGoRound2Btn');
        if (r2Btn) r2Btn.addEventListener('click', function () { closeAlertModal(); switchTab('round2'); });
        var profBtn = document.getElementById('alertGoProfileBtn');
        if (profBtn) profBtn.addEventListener('click', function () { closeAlertModal(); switchTab('profile'); });
        var supBtn = document.getElementById('alertGoSupportBtn');
        if (supBtn) supBtn.addEventListener('click', function () { closeAlertModal(); switchTab('support'); });
    }

    function closeAlertModal() {
        var modal = document.getElementById('alertPopupModal');
        if (modal) modal.style.display = 'none';
    }

    /* ---------------------------------------------------------
       6. SIMULATOR ENGINE
       --------------------------------------------------------- */
    function computeSimulation(c) {
        var s = c.simState || c.simBaseline;
        var totalMods = c.learningModules.length || 6;
        var modRatio = c.completedModules.length / totalMods;
        var onboardingBonus = s.onboardingReady ? 0.6 : 0;
        var weighted10 = (s.round2Coding * 0.42) + (s.coreJsReact * 0.28) + (s.backendReasoning * 0.16) + (modRatio * 10 * 0.08) + onboardingBonus;
        var projectedScore = Math.min(10, Math.max(1, weighted10));
        var probability = Math.min(96, Math.max(25, Math.round(projectedScore * 9.5)));

        var tier = { label: 'Emerging', badgeClass: 'bg-red-50 text-red-700 border-red-200', stroke: '#DC2626' };
        if (probability >= 82) tier = { label: 'Top Selection Ready', badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200', stroke: '#059669' };
        else if (probability >= 68) tier = { label: 'Strong Contender', badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200', stroke: '#059669' };
        else if (probability >= 52) tier = { label: 'Competitive', badgeClass: 'bg-amber-50 text-amber-700 border-amber-200', stroke: '#D97706' };

        var levers = [
            { name: 'Round 2 Live Coding Execution', gain: Math.round((10 - s.round2Coding) * 4.0), tip: 'Delivering a clean JD-aligned product module live carries the highest selection impact.' },
            { name: 'Core JS & React Depth', gain: Math.round((10 - s.coreJsReact) * 2.6), tip: 'Strong React state flow and bug-free async JS elevate live coding confidence.' },
            { name: 'Backend & System Reasoning', gain: Math.round((10 - s.backendReasoning) * 1.5), tip: 'Clear Express middleware and database trade-off reasoning strengthen your profile.' },
            { name: 'Learning Guide Completion', gain: Math.round((1 - modRatio) * 8), tip: 'Complete your 6 Learning Guide drills to boost readiness.' }
        ];
        levers.sort(function (a, b) { return b.gain - a.gain; });
        return { probability: probability, projectedScore: projectedScore, tier: tier, topLever: levers[0], modRatio: modRatio };
    }

    function computeLiveReadinessPct(c) {
        var sim = computeSimulation(c);
        var envVals = Object.values(c.envChecklist || {});
        var envRatio = envVals.length ? envVals.filter(Boolean).length / envVals.length : 0;
        var modRatio = c.learningModules.length ? c.completedModules.length / c.learningModules.length : 0;
        return Math.min(100, Math.round((sim.probability * 0.50) + (modRatio * 100 * 0.25) + (envRatio * 100 * 0.25)));
    }

    /* ---------------------------------------------------------
       7. AUTHENTICATION GATE
       --------------------------------------------------------- */
    var loginScreen = document.getElementById('loginScreen');
    var appShell = document.getElementById('appShell');
    var adminShell = document.getElementById('adminShell');
    var loginBox = document.getElementById('loginBox');
    var cidInput = document.getElementById('cidInput');
    var passwordInput = document.getElementById('passwordInput');
    var togglePasswordBtn = document.getElementById('togglePasswordBtn');
    var signInBtn = document.getElementById('signInBtn');
    var loginErrorBox = document.getElementById('loginErrorBox');
    var loginErrorTitle = document.getElementById('loginErrorTitle');
    var loginErrorMsg = document.getElementById('loginErrorMsg');

    function clearLoginError() {
        if (loginErrorBox) loginErrorBox.style.display = 'none';
        if (cidInput) cidInput.classList.remove('input-invalid');
        if (passwordInput) passwordInput.classList.remove('input-invalid');
    }

    function showLoginError(title, message, highlightCid, highlightPwd, focusEl, clearPwd) {
        if (loginScreen) loginScreen.style.display = 'flex';
        if (appShell) appShell.style.display = 'none';
        if (adminShell) adminShell.style.display = 'none';
        if (loginErrorTitle) loginErrorTitle.textContent = title;
        if (loginErrorMsg) loginErrorMsg.textContent = message;
        if (loginErrorBox) loginErrorBox.style.display = 'block';
        if (cidInput) cidInput.classList.toggle('input-invalid', !!highlightCid);
        if (passwordInput) passwordInput.classList.toggle('input-invalid', !!highlightPwd);
        if (clearPwd && passwordInput) passwordInput.value = '';
        if (loginBox) {
            loginBox.classList.remove('shake-error');
            void loginBox.offsetWidth;
            loginBox.classList.add('shake-error');
        }
        if (focusEl && typeof focusEl.focus === 'function') focusEl.focus();
    }

    async function enterCandidatePortal(candidate, showAlerts) {
        activeCID = candidate.cid;
        activeCandidate = candidate;
        adminToken = null;
        try { localStorage.setItem(SESSION_KEY, JSON.stringify({ role: 'candidate', cid: candidate.cid })); } catch (e) {}

        clearLoginError();
        if (loginScreen) loginScreen.style.display = 'none';
        if (adminShell) adminShell.style.display = 'none';
        if (appShell) appShell.style.display = 'flex';

        await refreshCandidateData();
        var pill = document.getElementById('headerCandidatePill');
        if (pill) pill.textContent = activeCandidate.fullName + ' · ' + activeCandidate.cid;
        updateRagHeader();
        startCountdownTicker();
        switchTab('journey');
        window.scrollTo({ top: 0, behavior: 'instant' });

        if (showAlerts) openAlertModal();
        await checkAndShowPendingPmAlerts();
    }

    async function checkAndShowPendingPmAlerts() {
        if (!activeCID) return;
        try {
            var res = await apiJson('/api/candidate/' + encodeURIComponent(activeCID) + '/alerts');
            pendingPmAlerts = (res && Array.isArray(res.alerts)) ? res.alerts : [];
            showNextForcedPmAlert();
        } catch (e) {}
    }

    function showNextForcedPmAlert() {
        var modal = document.getElementById('pmForcedModal');
        if (!modal) return;
        if (!pendingPmAlerts.length) {
            modal.style.display = 'none';
            return;
        }
        var a = pendingPmAlerts[0];
        var pmLabel = (a.pmName && a.pmName !== 'Product Manager')
            ? a.pmName + ' (Product Manager)'
            : 'Product Manager';
        var senderEl = document.getElementById('pmForcedSender');
        var titleEl = document.getElementById('pmForcedTitle');
        var msgEl = document.getElementById('pmForcedMessage');
        var ansEl = document.getElementById('pmForcedAnswer');
        if (senderEl) senderEl.textContent = 'Message from ' + pmLabel;
        if (titleEl) titleEl.textContent = a.title || 'Action Required';
        if (msgEl) msgEl.textContent = a.message || '';
        if (ansEl) { ansEl.value = ''; }
        modal.style.display = 'flex';
        if (ansEl) setTimeout(function () { ansEl.focus(); }, 50);
    }

    async function enterAdminPortal(token) {
        adminToken = token;
        activeCID = null;
        activeCandidate = null;
        if (countdownInterval) clearInterval(countdownInterval);
        try { localStorage.setItem(SESSION_KEY, JSON.stringify({ role: 'admin', token: token })); } catch (e) {}

        clearLoginError();
        if (loginScreen) loginScreen.style.display = 'none';
        if (appShell) appShell.style.display = 'none';
        if (adminShell) adminShell.style.display = 'flex';

        await loadAndRenderAdmin();
        window.scrollTo({ top: 0, behavior: 'instant' });
    }

    async function handleLogin() {
        var cid = (cidInput.value || '').trim();
        var pwd = (passwordInput.value || '').trim();
        if (!cid || !pwd) {
            showLoginError('Credentials Required', 'Please enter both your Candidate ID and Password.', !cid, !pwd, !cid ? cidInput : passwordInput, false);
            return;
        }
        signInBtn.disabled = true;
        signInBtn.textContent = 'Signing in...';
        try {
            var res = await apiJson('/api/login', {
                method: 'POST',
                body: JSON.stringify({ cid: cid, password: pwd })
            });
            if (res.role === 'admin' && res.token) await enterAdminPortal(res.token);
            else if (res.role === 'candidate' && res.candidate) await enterCandidatePortal(res.candidate, true);
        } catch (err) {
            if (err.code === 'CANDIDATE_NOT_FOUND') showLoginError('Candidate Not Found', 'No account matches "' + cid + '".', true, false, cidInput, false);
            else if (err.code === 'INVALID_PASSWORD') showLoginError('Incorrect Password', 'The password entered is incorrect.', false, true, passwordInput, true);
            else showLoginError('Sign-In Notice', err.message || 'Unable to sign in.', true, true, cidInput, false);
        } finally {
            signInBtn.disabled = false;
            signInBtn.textContent = 'Continue';
        }
    }

    function signOutAll() {
        activeCID = null;
        activeCandidate = null;
        adminToken = null;
        if (countdownInterval) clearInterval(countdownInterval);
        if (drillTimerInterval) clearInterval(drillTimerInterval);
        drillTimerRunning = false;
        try { localStorage.removeItem(SESSION_KEY); } catch (e) {}
        closeRagDrawer();
        closeAlertModal();
        closeCmdPalette();
        if (appShell) appShell.style.display = 'none';
        if (adminShell) adminShell.style.display = 'none';
        if (loginScreen) loginScreen.style.display = 'flex';
        cidInput.value = '';
        passwordInput.value = '';
        clearLoginError();
        window.scrollTo({ top: 0, behavior: 'instant' });
    }

    /* ---------------------------------------------------------
       8. TAB ROUTING & REDESIGNED VIEWS
       --------------------------------------------------------- */
    function openProfileReviewModal() {
        var modal = document.getElementById('profileReviewModal');
        if (modal) modal.style.display = 'flex';
    }

    function closeProfileReviewModal() {
        var modal = document.getElementById('profileReviewModal');
        if (modal) modal.style.display = 'none';
    }

    function switchTab(tabName) {
        if (!activeCandidate) return;
        if (activeCandidate.profileStatus === 'under_review' && tabName !== 'journey') {
            openProfileReviewModal();
            return;
        }
        activeTab = tabName;
        document.querySelectorAll('.nav-tab').forEach(function (btn) {
            btn.classList.toggle('active', btn.getAttribute('data-tab') === tabName);
        });
        window.scrollTo({ top: 0, behavior: 'instant' });
        renderActiveTab();
    }

    function renderActiveTab() {
        var container = document.getElementById('tabContent');
        if (!container || !activeCandidate) return;
        if (activeTab === 'journey') renderHome(container);
        else if (activeTab === 'report') renderAssessment(container);
        else if (activeTab === 'round2') renderInterviewHub(container);
        else if (activeTab === 'growth') renderPrepStudio(container);
        else if (activeTab === 'profile') renderVaultProfile(container);
        else if (activeTab === 'support') renderHelpDesk(container);
    }

    /* ---------------------------------------------------------
       TAB 1: HOME (BENTO + SEGMENTED PIPELINE + ACTIVITY FEED)
       --------------------------------------------------------- */
    function renderHome(container) {
        var c = activeCandidate;
        var liveReadiness = computeLiveReadinessPct(c);
        var comp = getProfileCompleteness(c);
        var parts = getDeadlineParts(c.round2DeadlineAt);
        var booked = round2SlotsState.myBookedSlot;
        var repliedTickets = candidateTickets.filter(function (t) { return Boolean(t.adminReply); });

        var stages = [
            { name: 'Round 1: Technical', status: c.round1Status, done: c.round1Status === 'Cleared' },
            { name: 'Round 2: Live Coding', status: c.round2Status, done: c.round2Status === 'Cleared' || c.round2Status === 'Scheduled' },
            { name: 'Round 3: Founder', status: c.round3Status, done: c.round3Status === 'Cleared' },
            { name: 'Final Offer', status: c.offerStatus, done: c.offerStatus === 'Offered' }
        ];

        var pipelineHtml = stages.map(function (st) {
            return (
                '<div class="p-3.5 rounded-lg border ' + (st.done ? 'border-neutral-300 bg-canvas' : 'border-line bg-white') + '">' +
                    '<div class="flex items-center justify-between gap-2 mb-1">' +
                        '<span class="text-xs font-medium text-ink">' + st.name + '</span>' +
                        '<span class="text-[10px] font-medium px-2 py-0.5 rounded border ' + getStatusBadgeClass(st.status) + '">' + escapeHtml(st.status) + '</span>' +
                    '</div>' +
                    '<div class="w-full h-1 rounded-full bg-neutral-200 overflow-hidden mt-2">' +
                        '<div class="h-full ' + (st.done ? 'bg-ink w-full' : 'bg-neutral-400 w-1/3') + '"></div>' +
                    '</div>' +
                '</div>'
            );
        }).join('');

        var activityItems = [
            { title: 'Round 1 Evaluation Cleared', time: '2 Dec 2026', desc: 'Calibrated GPA ' + c.calibratedGpa.toFixed(3) + '/10 (Grade ' + c.grade + ')' },
            booked
                ? { title: 'Round 2 Slot Confirmed', time: booked.slotLabel, desc: booked.timeWindow + ' · ' + booked.interviewer }
                : { title: 'Round 2 Slot Pending', time: 'Due 14 Dec', desc: 'Self-schedule your 1-on-1 session in Interview Hub' },
            repliedTickets.length
                ? { title: 'Hiring Team Replied', time: 'Support', desc: repliedTickets[0].subject + ': ' + repliedTickets[0].adminReply }
                : { title: 'Profile & Vault Status', time: comp.pct + '%', desc: comp.isComplete ? 'All profile & document links verified' : 'Missing: ' + comp.missing.slice(0, 2).join(', ') }
        ];

        container.innerHTML =
            '<div class="space-y-6">' +
                '<!-- Hero Header + Live Window -->' +
                '<div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4">' +
                    '<div>' +
                        '<div class="text-xs text-muted">CID ' + c.cid + ' &middot; ' + escapeHtml(c.role) + ' &middot; Product Manager: <strong class="text-ink font-medium">' + escapeHtml(c.productManager || 'Pending Assignment') + '</strong></div>' +
                        '<h1 class="text-2xl font-semibold tracking-[-0.025em] text-ink mt-0.5">Welcome back, ' + escapeHtml(c.fullName) + '</h1>' +
                    '</div>' +
                    '<div class="flex flex-wrap items-center gap-2.5">' +
                        '<div class="e-card px-3.5 py-2 flex items-center gap-3">' +
                            '<span class="text-[11px] text-muted">12-Day Window</span>' +
                            '<span class="live-countdown-timer text-xs font-semibold tabular-nums text-ink">' + escapeHtml(parts.formatted) + '</span>' +
                        '</div>' +
                        (!booked
                            ? '<button type="button" id="homeBookBtn" class="px-4 py-2 rounded-lg bg-ink hover:bg-neutral-800 text-white text-xs font-medium cursor-pointer">Schedule Interview</button>'
                            : '<button type="button" id="homeBookBtn" class="px-4 py-2 rounded-lg bg-white hover:bg-neutral-50 border border-line text-ink text-xs font-medium cursor-pointer">View Confirmed Slot</button>') +
                    '</div>' +
                '</div>' +

                (c.profileStatus === 'under_review'
                    ? '<div class="e-card p-4 border-amber-200 bg-amber-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2">' +
                          '<div><div class="text-xs font-semibold text-amber-900">Profile Under Review</div><p class="text-xs text-amber-800 mt-0.5">Your updated profile has been submitted for verification. Only Home is accessible until the Hiring Team approves your profile.</p></div>' +
                          '<span class="text-[11px] font-medium px-2.5 py-1 rounded bg-white border border-amber-200 text-amber-800 shrink-0">Under Review</span>' +
                      '</div>'
                    : c.profileStatus === 'changes_requested'
                    ? '<div class="e-card p-4 border-red-200 bg-red-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2">' +
                          '<div><div class="text-xs font-semibold text-red-900">Profile Update Requested</div><p class="text-xs text-red-800 mt-0.5">Please review the Hiring Team note and update your details in Vault &amp; Profile.</p></div>' +
                          '<button type="button" data-jump="profile" class="home-jump px-3 py-1.5 rounded-lg bg-ink text-white text-xs font-medium shrink-0 cursor-pointer">Update Profile</button>' +
                      '</div>'
                    : '') +

                (c.adminRemarks ? '<div class="e-card p-4 bg-neutral-50 text-xs text-ink"><strong class="font-semibold">Hiring Team Note:</strong> ' + escapeHtml(c.adminRemarks) + '</div>' : '') +

                '<!-- Segmented 4-Stage Pipeline -->' +
                '<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">' + pipelineHtml + '</div>' +

                '<!-- 3-Column Bento Grid -->' +
                '<div class="grid grid-cols-1 md:grid-cols-3 gap-4">' +
                    '<div class="e-card p-5 flex flex-col justify-between space-y-4">' +
                        '<div class="flex items-center justify-between">' +
                            '<span class="text-xs font-medium text-muted">Assessment Score</span>' +
                            '<button type="button" data-jump="report" class="home-jump text-[11px] font-medium text-ink hover:underline cursor-pointer">Inspect &rarr;</button>' +
                        '</div>' +
                        '<div>' +
                            '<div class="text-3xl font-semibold tracking-tight tabular-nums text-ink">' + c.calibratedGpa.toFixed(3) + '</div>' +
                            '<div class="text-xs text-muted mt-1">Grade ' + escapeHtml(c.grade) + ' &middot; Practical ' + c.practicalGpa.toFixed(2) + '/10 (45% wt)</div>' +
                        '</div>' +
                    '</div>' +

                    '<div class="e-card p-5 flex flex-col justify-between space-y-4">' +
                        '<div class="flex items-center justify-between">' +
                            '<span class="text-xs font-medium text-muted">Readiness &amp; Vault</span>' +
                            '<button type="button" data-jump="profile" class="home-jump text-[11px] font-medium text-ink hover:underline cursor-pointer">Manage &rarr;</button>' +
                        '</div>' +
                        '<div>' +
                            '<div class="text-3xl font-semibold tracking-tight tabular-nums text-ink">' + liveReadiness + '%</div>' +
                            '<div class="text-xs text-muted mt-1">Profile &amp; Vault: ' + comp.pct + '% complete</div>' +
                        '</div>' +
                    '</div>' +

                    '<div class="e-card p-5 space-y-3">' +
                        '<div class="flex items-center justify-between">' +
                            '<span class="text-xs font-medium text-muted">Recent Activity</span>' +
                            '<button type="button" data-jump="support" class="home-jump text-[11px] font-medium text-ink hover:underline cursor-pointer">Help Desk &rarr;</button>' +
                        '</div>' +
                        '<div class="space-y-2.5">' +
                            activityItems.map(function (a) {
                                return '<div class="text-xs"><div class="flex justify-between gap-2"><span class="font-medium text-ink">' + escapeHtml(a.title) + '</span><span class="text-[11px] text-muted shrink-0">' + escapeHtml(a.time) + '</span></div><p class="text-[11px] text-muted truncate">' + escapeHtml(a.desc) + '</p></div>';
                            }).join('') +
                        '</div>' +
                    '</div>' +
                '</div>' +

                '<!-- Bottom Split: Focus Priorities + Role Terms -->' +
                '<div class="grid grid-cols-1 lg:grid-cols-12 gap-4">' +
                    '<div class="lg:col-span-7 e-card p-5">' +
                        '<div class="flex items-center justify-between mb-3">' +
                            '<h2 class="text-xs font-semibold text-ink">Top Focus Priorities</h2>' +
                            '<button type="button" data-jump="growth" class="home-jump text-[11px] font-medium text-ink hover:underline cursor-pointer">Open Prep Studio &rarr;</button>' +
                        '</div>' +
                        '<div class="divide-y divide-line">' +
                            c.topPriorities.map(function (p, i) {
                                return '<div class="py-3 first:pt-0 last:pb-0 flex gap-3"><span class="text-xs font-semibold text-muted tabular-nums">0' + (i + 1) + '</span><div><div class="text-xs font-medium text-ink">' + escapeHtml(p.title) + '</div><p class="text-xs text-muted mt-0.5 leading-relaxed">' + escapeHtml(p.detail) + '</p></div></div>';
                            }).join('') +
                        '</div>' +
                    '</div>' +

                    '<div class="lg:col-span-5 e-card p-5 space-y-3">' +
                        '<h2 class="text-xs font-semibold text-ink">Role Terms &amp; Growth</h2>' +
                        '<div class="grid grid-cols-2 gap-2.5 text-xs">' +
                            '<div class="p-3 rounded-lg bg-canvas border border-line"><div class="text-[10px] text-muted">Work Week</div><div class="font-medium text-ink mt-0.5">6-Day Schedule</div></div>' +
                            '<div class="p-3 rounded-lg bg-canvas border border-line"><div class="text-[10px] text-muted">Onboarding</div><div class="font-medium text-ink mt-0.5">3-Week No-Holiday</div></div>' +
                            '<div class="p-3 rounded-lg bg-canvas border border-line"><div class="text-[10px] text-muted">Mode</div><div class="font-medium text-ink mt-0.5">Remote Task-Based</div></div>' +
                            '<div class="p-3 rounded-lg bg-canvas border border-line"><div class="text-[10px] text-muted">Growth</div><div class="font-medium text-ink mt-0.5">Up to 200% Hike</div></div>' +
                        '</div>' +
                        '<p class="text-xs text-muted leading-relaxed">Projects: MERN stack, full-stack apps, ERP solutions, and AI agents. Requires personal laptop &amp; stable Wi-Fi.</p>' +
                    '</div>' +
                '</div>' +
            '</div>';

        document.getElementById('homeBookBtn').addEventListener('click', function () { switchTab('round2'); });
        container.querySelectorAll('.home-jump').forEach(function (btn) {
            btn.addEventListener('click', function () { switchTab(btn.getAttribute('data-jump')); });
        });
    }

    /* ---------------------------------------------------------
       TAB 2: ASSESSMENT (MASTER-DETAIL INSPECTOR)
       --------------------------------------------------------- */
    function renderAssessment(container) {
        var c = activeCandidate;
        var params = c.parameters || [];
        if (selectedParamIdx >= params.length) selectedParamIdx = 0;
        var sel = params[selectedParamIdx];

        var listHtml = params.map(function (p, idx) {
            var isAct = idx === selectedParamIdx;
            return (
                '<button type="button" data-pidx="' + idx + '" class="param-select-btn w-full p-4 text-left transition-colors cursor-pointer ' + (isAct ? 'bg-canvas font-semibold' : 'bg-white hover:bg-canvas') + '">' +
                    '<div class="flex items-center justify-between gap-2">' +
                        '<span class="text-xs text-ink">' + escapeHtml(p.title) + '</span>' +
                        '<span class="text-xs font-semibold tabular-nums text-ink">' + p.score.toFixed(2) + '/10</span>' +
                    '</div>' +
                    '<div class="text-[11px] text-muted mt-0.5">Weight ' + p.weight + '%</div>' +
                '</button>'
            );
        }).join('');

        container.innerHTML =
            '<div class="space-y-5">' +
                '<div class="e-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">' +
                    '<div>' +
                        '<div class="text-[11px] text-muted">Tri-Source Evaluation (Interviewer &middot; AI Analytics &middot; Internal Team)</div>' +
                        '<h1 class="text-lg font-semibold text-ink mt-0.5">Calibrated GPA: ' + c.calibratedGpa.toFixed(3) + ' / 10 (Grade ' + escapeHtml(c.grade) + ')</h1>' +
                    '</div>' +
                    '<button type="button" id="printReportBtn" class="px-4 py-2 rounded-lg bg-ink hover:bg-neutral-800 text-white text-xs font-medium cursor-pointer shrink-0">Export / Print PDF</button>' +
                '</div>' +

                '<div class="grid grid-cols-1 lg:grid-cols-12 gap-5">' +
                    '<div class="lg:col-span-5 e-card divide-y divide-line overflow-hidden">' + listHtml + '</div>' +
                    '<div class="lg:col-span-7 e-card p-6 space-y-5">' +
                        (sel
                            ? '<div class="flex items-start justify-between gap-3 border-b border-line pb-4">' +
                                  '<div>' +
                                      '<div class="text-[11px] text-muted">Parameter Weight: ' + sel.weight + '%</div>' +
                                      '<h2 class="text-base font-semibold text-ink mt-0.5">' + escapeHtml(sel.title) + '</h2>' +
                                  '</div>' +
                                  '<div class="text-2xl font-semibold tabular-nums text-ink">' + sel.score.toFixed(2) + '<span class="text-xs font-normal text-muted"> / 10</span></div>' +
                              '</div>' +
                              '<div class="space-y-4 text-xs">' +
                                  '<div><div class="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 mb-1">Strengths Observed</div><p class="text-muted leading-relaxed">' + escapeHtml(sel.wentWell) + '</p></div>' +
                                  '<div><div class="text-[11px] font-semibold uppercase tracking-wider text-amber-700 mb-1">Gaps to Close</div><p class="text-muted leading-relaxed">' + escapeHtml(sel.gaps) + '</p></div>' +
                                  '<div class="p-4 rounded-lg bg-canvas border border-line"><div class="text-[11px] font-semibold uppercase tracking-wider text-ink mb-1">Production Benchmark</div><p class="text-ink leading-relaxed">' + escapeHtml(sel.benchmark) + '</p></div>' +
                              '</div>'
                            : '') +
                    '</div>' +
                '</div>' +
            '</div>';

        document.getElementById('printReportBtn').addEventListener('click', function () { window.print(); });
        container.querySelectorAll('.param-select-btn').forEach(function (btn) {
            btn.addEventListener('click', function () {
                selectedParamIdx = Number(btn.getAttribute('data-pidx'));
                renderAssessment(document.getElementById('tabContent'));
            });
        });
    }

    /* ---------------------------------------------------------
       TAB 3: INTERVIEW HUB (DATE-GROUPED SLOTS + PRE-FLIGHT CHECK)
       --------------------------------------------------------- */
    function renderInterviewHub(container) {
        var c = activeCandidate;
        var env = c.envChecklist;
        var doneEnv = Object.values(env).filter(Boolean).length;
        var booked = round2SlotsState.myBookedSlot;
        var avail = round2SlotsState.availableSlots || [];
        var parts = getDeadlineParts(c.round2DeadlineAt);

        // Group available slots by slotLabel
        var grouped = {};
        avail.forEach(function (s) {
            if (!grouped[s.slotLabel]) grouped[s.slotLabel] = [];
            grouped[s.slotLabel].push(s);
        });
        var groupKeys = Object.keys(grouped);

        var groupedHtml = groupKeys.length
            ? groupKeys.map(function (dayLabel) {
                return (
                    '<div class="space-y-2">' +
                        '<div class="text-[11px] font-semibold text-muted">' + escapeHtml(dayLabel) + '</div>' +
                        '<div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">' +
                            grouped[dayLabel].map(function (s) {
                                return (
                                    '<div class="p-3 rounded-lg border border-line bg-canvas flex items-center justify-between gap-2">' +
                                        '<div class="min-w-0">' +
                                            '<div class="text-xs font-semibold text-ink">' + escapeHtml(s.timeWindow) + '</div>' +
                                            '<div class="text-[11px] text-muted">' + escapeHtml(s.interviewer) + '</div>' +
                                        '</div>' +
                                        '<button type="button" data-slot-id="' + s.id + '" class="book-slot-btn px-3 py-1.5 rounded-md bg-ink hover:bg-neutral-800 text-white text-[11px] font-medium shrink-0 cursor-pointer">' +
                                            (booked ? 'Switch' : 'Book') +
                                        '</button>' +
                                    '</div>'
                                );
                            }).join('') +
                        '</div>' +
                    '</div>'
                );
            }).join('')
            : '<div class="p-5 text-center text-xs text-muted border border-line rounded-lg bg-canvas">No open slots available right now.</div>';

        container.innerHTML =
            '<div class="space-y-5">' +
                '<div class="e-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">' +
                    '<div>' +
                        '<div class="flex items-center gap-2">' +
                            '<h1 class="text-base font-semibold text-ink">Round 2 — Live Hands-On Assessment</h1>' +
                            '<span class="text-[10px] font-medium px-2 py-0.5 rounded border ' + getStatusBadgeClass(c.round2Status) + '">' + escapeHtml(c.round2Status) + '</span>' +
                        '</div>' +
                        '<p class="text-xs text-muted mt-1">1-on-1 screen-share coding session. Booked slots are reserved exclusively for you.</p>' +
                    '</div>' +
                    '<div class="px-3.5 py-2 rounded-lg bg-canvas border border-line shrink-0">' +
                        '<div class="text-[10px] text-muted">12-Day Window</div>' +
                        '<div class="live-countdown-timer text-xs font-semibold tabular-nums text-ink">' + escapeHtml(parts.formatted) + '</div>' +
                    '</div>' +
                '</div>' +

                (booked
                    ? '<div class="e-card p-5 border-emerald-200 bg-emerald-50/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4">' +
                          '<div>' +
                              '<div class="text-[11px] font-semibold text-emerald-800">Confirmed Interview Slot</div>' +
                              '<div class="text-base font-semibold text-ink mt-0.5">' + escapeHtml(booked.slotLabel) + ' &middot; ' + escapeHtml(booked.timeWindow) + '</div>' +
                              '<div class="text-xs text-muted mt-0.5">Panel: ' + escapeHtml(booked.interviewer) + '</div>' +
                          '</div>' +
                          '<div class="flex flex-wrap gap-2">' +
                              '<button type="button" id="downloadIcsBtn" class="px-3 py-2 rounded-lg bg-white hover:bg-neutral-50 border border-line text-xs font-medium text-ink cursor-pointer">Download .ics</button>' +
                              (booked.meetingLink ? '<a href="' + escapeHtml(booked.meetingLink) + '" target="_blank" rel="noopener" class="px-3 py-2 rounded-lg bg-ink hover:bg-neutral-800 text-white text-xs font-medium">Join Meeting</a>' : '') +
                              '<button type="button" id="cancelSlotBtn" class="px-3 py-2 rounded-lg bg-white hover:bg-red-50 border border-line text-xs font-medium text-red-700 cursor-pointer">Release</button>' +
                          '</div>' +
                      '</div>'
                    : '') +

                '<div class="grid grid-cols-1 lg:grid-cols-12 gap-5">' +
                    '<div class="lg:col-span-7 e-card p-5 space-y-4">' +
                        '<h2 class="text-xs font-semibold uppercase tracking-wider text-muted">Available Slots (' + avail.length + ')</h2>' +
                        '<div class="space-y-4">' + groupedHtml + '</div>' +
                    '</div>' +

                    '<div class="lg:col-span-5 space-y-5">' +
                        '<div class="e-card p-5 space-y-3">' +
                            '<div class="flex items-center justify-between">' +
                                '<h3 class="text-xs font-semibold text-ink">Pre-Flight System Check</h3>' +
                                '<button type="button" id="runSysCheckBtn" class="px-3 py-1.5 rounded-lg bg-ink hover:bg-neutral-800 text-white text-[11px] font-medium cursor-pointer">Run Check</button>' +
                            '</div>' +
                            '<div id="sysCheckOutput" class="text-xs text-muted bg-canvas border border-line rounded-lg p-3 leading-relaxed">' +
                                (sysCheckResult ? escapeHtml(sysCheckResult) : 'Test server latency, WebRTC media APIs, and screen-share readiness.') +
                            '</div>' +
                        '</div>' +

                        '<div class="e-card p-5 space-y-3">' +
                            '<div class="flex items-center justify-between">' +
                                '<h3 class="text-xs font-semibold text-ink">Environment Checklist</h3>' +
                                '<span class="text-xs font-medium tabular-nums text-muted">' + doneEnv + ' / 5</span>' +
                            '</div>' +
                            '<div class="space-y-2">' +
                                renderEnvCheckItem('ideReady', 'VS Code / IDE configured', env.ideReady) +
                                renderEnvCheckItem('nodeGitReady', 'Node.js &amp; Git verified', env.nodeGitReady) +
                                renderEnvCheckItem('wifiScreenShare', 'Wi-Fi &amp; screen-share tested', env.wifiScreenShare) +
                                renderEnvCheckItem('devToolsReady', 'Browser DevTools ready', env.devToolsReady) +
                                renderEnvCheckItem('mernBoilerplate', 'MERN / React starter ready', env.mernBoilerplate) +
                            '</div>' +
                        '</div>' +
                    '</div>' +
                '</div>' +
            '</div>';

        var icsBtn = document.getElementById('downloadIcsBtn');
        if (icsBtn) icsBtn.addEventListener('click', function () { downloadSlotIcs(booked); });

        var sysBtn = document.getElementById('runSysCheckBtn');
        if (sysBtn) {
            sysBtn.addEventListener('click', async function () {
                var out = document.getElementById('sysCheckOutput');
                out.textContent = 'Running diagnostics...';
                var t0 = performance.now();
                try {
                    await fetch('/api/health');
                    var ms = Math.round(performance.now() - t0);
                    var mediaOk = Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
                    var shareOk = Boolean(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);
                    sysCheckResult = 'Latency: ' + ms + 'ms · Mic/Cam API: ' + (mediaOk ? 'Ready' : 'Check') + ' · Screen Share API: ' + (shareOk ? 'Ready' : 'Check');
                    out.textContent = sysCheckResult;
                    showToast('System check complete.');
                } catch (e) {
                    out.textContent = 'Diagnostic failed. Check your connection.';
                }
            });
        }

        container.querySelectorAll('.book-slot-btn').forEach(function (btn) {
            btn.addEventListener('click', async function () {
                var slotId = Number(btn.getAttribute('data-slot-id'));
                btn.disabled = true;
                btn.textContent = '...';
                try {
                    var res = await apiJson('/api/slots/book', {
                        method: 'POST',
                        body: JSON.stringify({ cid: activeCID, slotId: slotId })
                    });
                    round2SlotsState = { availableSlots: res.availableSlots, myBookedSlot: res.myBookedSlot };
                    activeCandidate.round2Status = res.round2Status || 'Scheduled';
                    updateAlertBadge();
                    renderInterviewHub(document.getElementById('tabContent'));
                    showToast('Interview slot confirmed.');
                } catch (err) {
                    showToast(err.message || 'Slot unavailable.');
                    await refreshCandidateData();
                    renderInterviewHub(document.getElementById('tabContent'));
                }
            });
        });

        var cancelBtn = document.getElementById('cancelSlotBtn');
        if (cancelBtn) {
            cancelBtn.addEventListener('click', async function () {
                try {
                    var res = await apiJson('/api/slots/cancel', { method: 'POST', body: JSON.stringify({ cid: activeCID }) });
                    round2SlotsState = { availableSlots: res.availableSlots, myBookedSlot: null };
                    activeCandidate.round2Status = res.round2Status || 'Yet to Schedule';
                    updateAlertBadge();
                    renderInterviewHub(document.getElementById('tabContent'));
                    showToast('Slot released.');
                } catch (err) { showToast('Could not release slot.'); }
            });
        }

        container.querySelectorAll('.env-check-btn').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var key = btn.getAttribute('data-env');
                activeCandidate.envChecklist[key] = !activeCandidate.envChecklist[key];
                saveCandidateRecord();
                renderInterviewHub(document.getElementById('tabContent'));
            });
        });
    }

    function renderEnvCheckItem(key, label, checked) {
        return (
            '<button type="button" data-env="' + key + '" class="env-check-btn w-full flex items-center gap-3 p-2.5 rounded-lg border text-left cursor-pointer ' + (checked ? 'bg-canvas border-neutral-300' : 'bg-white border-line hover:bg-canvas') + '">' +
                '<div class="w-4 h-4 rounded flex items-center justify-center shrink-0 ' + (checked ? 'bg-ink text-white' : 'bg-white border border-neutral-300') + '">' +
                    (checked ? '<svg class="w-3 h-3" fill="none" stroke="currentColor" stroke-width="3" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/></svg>' : '') +
                '</div>' +
                '<span class="text-xs ' + (checked ? 'text-muted line-through' : 'text-ink') + '">' + label + '</span>' +
            '</button>'
        );
    }

    /* ---------------------------------------------------------
       TAB 4: PREP STUDIO (SIMULATOR + QUIZ + SCRATCHPAD + DRILLS)
       --------------------------------------------------------- */
    function formatDrillTimer(sec) { return pad2(Math.floor(sec / 60)) + ':' + pad2(sec % 60); }

    function renderPrepStudio(container) {
        var c = activeCandidate;
        var s = c.simState || c.simBaseline;
        c.simState = s;
        var sim = computeSimulation(c);
        var qObj = QUIZ_BANK[quizIndex % QUIZ_BANK.length];

        var filteredMods = c.learningModules.filter(function (m) {
            var isDone = c.completedModules.indexOf(m.id) !== -1;
            if (growthFilter === 'pending') return !isDone;
            if (growthFilter === 'done') return isDone;
            if (growthFilter === 'high') return m.priority === 'High Impact';
            return true;
        });

        container.innerHTML =
            '<div class="space-y-5">' +
                '<div class="grid grid-cols-1 lg:grid-cols-12 gap-5">' +
                    '<!-- Left: Simulator + Timer -->' +
                    '<div class="lg:col-span-5 space-y-5">' +
                        '<div class="e-card p-5 space-y-4">' +
                            '<div class="flex items-center justify-between">' +
                                '<div><h2 class="text-sm font-semibold text-ink">Selection Readiness Simulator</h2><p class="text-[11px] text-muted">Model your Round 2 performance</p></div>' +
                                '<span id="simTierBadge" class="text-[10px] font-medium px-2 py-0.5 rounded border ' + sim.tier.badgeClass + '">' + escapeHtml(sim.tier.label) + '</span>' +
                            '</div>' +
                            '<div class="p-4 rounded-lg bg-canvas border border-line flex items-center justify-between">' +
                                '<div><div class="text-[11px] text-muted">Projected Odds</div><div id="simProbText" class="text-2xl font-semibold tabular-nums text-ink">' + sim.probability + '%</div></div>' +
                                '<div class="text-right"><div class="text-[11px] text-muted">Weighted Score</div><div id="simScoreText" class="text-sm font-semibold tabular-nums text-ink">' + sim.projectedScore.toFixed(2) + ' / 10</div></div>' +
                            '</div>' +
                            '<div class="space-y-3">' +
                                renderSimSlider('round2Coding', 'Round 2 Live Coding', s.round2Coding) +
                                renderSimSlider('coreJsReact', 'Core JS & React', s.coreJsReact) +
                                renderSimSlider('backendReasoning', 'Backend Reasoning', s.backendReasoning) +
                            '</div>' +
                            '<div class="grid grid-cols-2 gap-2">' +
                                '<button type="button" id="simResetBtn" class="py-2 rounded-lg border border-line bg-white hover:bg-neutral-50 text-xs font-medium text-ink cursor-pointer">Reset</button>' +
                                '<button type="button" id="simSaveBtn" class="py-2 rounded-lg bg-ink hover:bg-neutral-800 text-white text-xs font-medium cursor-pointer">Save Target</button>' +
                            '</div>' +
                        '</div>' +

                        '<div class="e-card p-4 flex items-center justify-between gap-3">' +
                            '<div><div class="text-[11px] text-muted">15-Min Drill Sprint Timer</div><div id="drillTimerDisplay" class="text-lg font-semibold tabular-nums text-ink mt-0.5">' + formatDrillTimer(drillSecondsLeft) + '</div></div>' +
                            '<div class="flex gap-1.5">' +
                                '<button type="button" id="drillToggleBtn" class="px-3 py-1.5 rounded-lg bg-ink text-white text-xs font-medium cursor-pointer">' + (drillTimerRunning ? 'Pause' : 'Start') + '</button>' +
                                '<button type="button" id="drillResetBtn" class="px-3 py-1.5 rounded-lg border border-line bg-white text-xs font-medium text-ink cursor-pointer">Reset</button>' +
                            '</div>' +
                        '</div>' +
                    '</div>' +

                    '<!-- Right: Interactive Gap Quiz + Mini Code Scratchpad -->' +
                    '<div class="lg:col-span-7 space-y-5">' +
                        '<div class="e-card p-5 space-y-3">' +
                            '<div class="flex items-center justify-between">' +
                                '<h2 class="text-sm font-semibold text-ink">JD Gap Quick Check (' + (quizIndex + 1) + '/' + QUIZ_BANK.length + ')</h2>' +
                                '<span class="text-xs font-medium text-muted tabular-nums">Score: ' + quizScore + '</span>' +
                            '</div>' +
                            '<p class="text-xs font-medium text-ink leading-relaxed">' + escapeHtml(qObj.q) + '</p>' +
                            '<div class="grid grid-cols-1 sm:grid-cols-2 gap-2">' +
                                qObj.opts.map(function (opt, idx) {
                                    var cls = 'bg-white border-line hover:bg-canvas text-ink';
                                    if (quizAnswered) {
                                        if (idx === qObj.ans) cls = 'bg-emerald-50 border-emerald-300 text-emerald-900 font-medium';
                                        else if (idx === quizSelected) cls = 'bg-red-50 border-red-300 text-red-900';
                                    }
                                    return '<button type="button" data-qopt="' + idx + '" class="quiz-opt-btn p-2.5 rounded-lg border text-left text-xs transition-colors cursor-pointer ' + cls + '">' + escapeHtml(opt) + '</button>';
                                }).join('') +
                            '</div>' +
                            (quizAnswered
                                ? '<div class="p-3 rounded-lg bg-canvas border border-line flex items-center justify-between gap-3">' +
                                      '<p class="text-[11px] text-muted">' + escapeHtml(qObj.exp) + '</p>' +
                                      '<button type="button" id="quizNextBtn" class="px-3 py-1.5 rounded-md bg-ink text-white text-[11px] font-medium shrink-0 cursor-pointer">Next</button>' +
                                  '</div>'
                                : '') +
                        '</div>' +

                        '<div class="e-card p-5 space-y-3">' +
                            '<div class="flex items-center justify-between">' +
                                '<h2 class="text-sm font-semibold text-ink">Warm-Up Code Scratchpad</h2>' +
                                '<button type="button" id="runScratchBtn" class="px-3 py-1.5 rounded-lg bg-ink text-white text-[11px] font-medium cursor-pointer">Run Preview</button>' +
                            '</div>' +
                            '<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">' +
                                '<textarea id="scratchCode" rows="5" class="w-full font-mono text-[11px] bg-canvas border border-line rounded-lg p-3 text-ink outline-none resize-none">&lt;div style="font-family:sans-serif;padding:8px"&gt;\n  &lt;h4 style="margin:0"&gt;Vforever Warm-Up&lt;/h4&gt;\n  &lt;p id="out" style="font-size:12px;color:#555"&gt;Ready&lt;/p&gt;\n&lt;/div&gt;</textarea>' +
                                '<iframe id="scratchFrame" sandbox="allow-scripts" class="w-full h-[116px] bg-white border border-line rounded-lg"></iframe>' +
                            '</div>' +
                        '</div>' +
                    '</div>' +
                '</div>' +

                '<!-- Learning Guide Queue -->' +
                '<div class="e-card overflow-hidden">' +
                    '<div class="p-4 border-b border-line flex flex-wrap items-center justify-between gap-3">' +
                        '<div><h3 class="text-sm font-semibold text-ink">Personalized Learning Guide</h3><p class="text-[11px] text-muted">' + c.completedModules.length + ' of ' + c.learningModules.length + ' drills completed</p></div>' +
                        '<div class="flex flex-wrap gap-1.5">' +
                            [{ k: 'all', l: 'All' }, { k: 'high', l: 'High Impact' }, { k: 'pending', l: 'Pending' }, { k: 'done', l: 'Completed' }].map(function (f) {
                                return '<button type="button" data-gfilter="' + f.k + '" class="growth-filter-btn px-2.5 py-1 rounded-md text-[11px] font-medium border cursor-pointer ' + (growthFilter === f.k ? 'bg-ink text-white border-ink' : 'bg-white text-muted border-line') + '">' + f.l + '</button>';
                            }).join('') +
                        '</div>' +
                    '</div>' +
                    '<div class="divide-y divide-line">' +
                        filteredMods.map(function (m) {
                            var isDone = c.completedModules.indexOf(m.id) !== -1;
                            return (
                                '<div class="p-4 flex items-start gap-3">' +
                                    '<button type="button" data-mod="' + m.id + '" class="mod-toggle w-4 h-4 rounded flex items-center justify-center shrink-0 mt-0.5 cursor-pointer ' + (isDone ? 'bg-ink text-white' : 'bg-white border border-neutral-300') + '">' +
                                        (isDone ? '<svg class="w-3 h-3" fill="none" stroke="currentColor" stroke-width="3" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/></svg>' : '') +
                                    '</button>' +
                                    '<div class="flex-1 space-y-1">' +
                                        '<div class="flex items-center justify-between gap-2"><span class="text-xs font-semibold text-ink ' + (isDone ? 'line-through text-muted' : '') + '">' + escapeHtml(m.title) + '</span><span class="text-[10px] text-muted">' + escapeHtml(m.priority) + ' &middot; ' + escapeHtml(m.time) + '</span></div>' +
                                        '<p class="text-xs text-muted leading-relaxed">' + escapeHtml(m.cheatsheet) + '</p>' +
                                        '<p class="text-[11px] text-ink bg-canvas border border-line rounded px-2.5 py-1.5 mt-1"><strong>Drill:</strong> ' + escapeHtml(m.drill) + '</p>' +
                                    '</div>' +
                                '</div>'
                            );
                        }).join('') +
                    '</div>' +
                '</div>' +
            '</div>';

        document.getElementById('runScratchBtn').addEventListener('click', function () {
            document.getElementById('scratchFrame').srcdoc = document.getElementById('scratchCode').value;
        });
        document.getElementById('scratchFrame').srcdoc = document.getElementById('scratchCode').value;

        container.querySelectorAll('.quiz-opt-btn').forEach(function (btn) {
            btn.addEventListener('click', function () {
                if (quizAnswered) return;
                quizSelected = Number(btn.getAttribute('data-qopt'));
                quizAnswered = true;
                if (quizSelected === qObj.ans) quizScore++;
                renderPrepStudio(document.getElementById('tabContent'));
            });
        });
        var nextQ = document.getElementById('quizNextBtn');
        if (nextQ) {
            nextQ.addEventListener('click', function () {
                quizIndex = (quizIndex + 1) % QUIZ_BANK.length;
                if (quizIndex === 0) quizScore = 0;
                quizAnswered = false;
                quizSelected = null;
                renderPrepStudio(document.getElementById('tabContent'));
            });
        }

        container.querySelectorAll('.growth-filter-btn').forEach(function (btn) {
            btn.addEventListener('click', function () {
                growthFilter = btn.getAttribute('data-gfilter');
                renderPrepStudio(document.getElementById('tabContent'));
            });
        });

        document.getElementById('drillToggleBtn').addEventListener('click', function () {
            drillTimerRunning = !drillTimerRunning;
            if (drillTimerRunning) {
                drillTimerInterval = setInterval(function () {
                    if (drillSecondsLeft <= 0) { clearInterval(drillTimerInterval); drillTimerRunning = false; showToast('Sprint complete.'); return; }
                    drillSecondsLeft--;
                    var d = document.getElementById('drillTimerDisplay');
                    if (d) d.textContent = formatDrillTimer(drillSecondsLeft);
                }, 1000);
            } else clearInterval(drillTimerInterval);
            this.textContent = drillTimerRunning ? 'Pause' : 'Start';
        });
        document.getElementById('drillResetBtn').addEventListener('click', function () {
            clearInterval(drillTimerInterval);
            drillTimerRunning = false;
            drillSecondsLeft = 15 * 60;
            renderPrepStudio(document.getElementById('tabContent'));
        });

        container.querySelectorAll('.sim-slider-input').forEach(function (inp) {
            inp.addEventListener('input', function () {
                var key = inp.getAttribute('data-key');
                activeCandidate.simState[key] = Number(inp.value);
                var v = document.getElementById('val-' + key);
                if (v) v.textContent = inp.value + ' / 10';
                var sim = computeSimulation(activeCandidate);
                document.getElementById('simProbText').textContent = sim.probability + '%';
                document.getElementById('simScoreText').textContent = sim.projectedScore.toFixed(2) + ' / 10';
                var b = document.getElementById('simTierBadge');
                b.textContent = sim.tier.label;
                b.className = 'text-[10px] font-medium px-2 py-0.5 rounded border ' + sim.tier.badgeClass;
            });
        });

        container.querySelectorAll('.mod-toggle').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var id = btn.getAttribute('data-mod');
                var idx = activeCandidate.completedModules.indexOf(id);
                if (idx >= 0) activeCandidate.completedModules.splice(idx, 1);
                else activeCandidate.completedModules.push(id);
                saveCandidateRecord();
                renderPrepStudio(document.getElementById('tabContent'));
            });
        });

        document.getElementById('simResetBtn').addEventListener('click', function () {
            activeCandidate.simState = Object.assign({}, activeCandidate.simBaseline);
            saveCandidateRecord();
            renderPrepStudio(document.getElementById('tabContent'));
            showToast('Simulator reset.');
        });
        document.getElementById('simSaveBtn').addEventListener('click', function () {
            saveCandidateRecord();
            showToast('Target saved.');
        });
    }

    function renderSimSlider(key, label, value) {
        return '<div><div class="flex justify-between text-xs mb-1"><span class="font-medium text-ink">' + label + '</span><span id="val-' + key + '" class="font-semibold tabular-nums text-ink">' + value + ' / 10</span></div><input type="range" min="1" max="10" value="' + value + '" data-key="' + key + '" class="sim-slider-input e-slider" /></div>';
    }

    /* ---------------------------------------------------------
       TAB 5: VAULT & PROFILE
       --------------------------------------------------------- */
    function renderVaultProfile(container) {
        var c = activeCandidate;
        var comp = getProfileCompleteness(c);
        var docs = c.documents || {};

        var skillChips = c.skills.map(function (skill, idx) {
            return '<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-canvas border border-line text-xs font-medium text-ink"><span>' + escapeHtml(skill) + '</span><button type="button" data-skill-idx="' + idx + '" class="remove-skill-btn text-muted hover:text-red-700 cursor-pointer leading-none">&times;</button></span>';
        }).join('');

        container.innerHTML =
            '<div class="grid grid-cols-1 lg:grid-cols-12 gap-5">' +
                '<div class="lg:col-span-5 space-y-5">' +
                    '<div class="e-card p-5 space-y-4">' +
                        '<div class="flex items-center gap-3.5">' +
                            '<div class="w-14 h-14 rounded-lg bg-neutral-100 border border-line flex items-center justify-center text-base font-semibold text-ink overflow-hidden shrink-0">' +
                                (c.avatarDataUrl ? '<img src="' + c.avatarDataUrl + '" alt="Avatar" class="w-full h-full object-cover" />' : getInitials(c.fullName)) +
                            '</div>' +
                            '<div class="min-w-0 flex-1">' +
                                '<h2 class="text-base font-semibold text-ink truncate">' + escapeHtml(c.fullName) + '</h2>' +
                                '<p class="text-xs text-muted">CID ' + c.cid + ' &middot; ' + escapeHtml(c.role) + '</p>' +
                                '<label class="inline-block mt-2 px-2.5 py-1 rounded-md bg-white hover:bg-neutral-50 border border-line text-[11px] font-medium text-ink cursor-pointer">Upload Photo<input id="avatarUploadInput" type="file" accept="image/*" class="hidden" /></label>' +
                            '</div>' +
                        '</div>' +
                        '<div class="p-3 rounded-lg bg-canvas border border-line">' +
                            '<div class="flex justify-between text-xs mb-1.5"><span class="font-medium text-ink">Completeness</span><span class="font-semibold tabular-nums">' + comp.pct + '%</span></div>' +
                            '<div class="w-full h-1.5 rounded-full bg-neutral-200 overflow-hidden"><div class="h-full rounded-full bg-ink" style="width:' + comp.pct + '%"></div></div>' +
                            (!comp.isComplete ? '<p class="text-[11px] text-muted mt-1.5">Missing: ' + escapeHtml(comp.missing.join(', ')) + '</p>' : '') +
                        '</div>' +
                    '</div>' +

                    '<div class="e-card p-5 space-y-3.5">' +
                        '<div class="flex items-center justify-between"><h3 class="text-xs font-semibold text-ink">Document &amp; Project Vault</h3><span class="text-[10px] font-medium px-2 py-0.5 rounded border ' + getStatusBadgeClass(docs.verificationStatus || 'Pending Review') + '">' + escapeHtml(docs.verificationStatus || 'Pending Review') + '</span></div>' +
                        '<div><label class="block text-[11px] font-medium text-ink mb-1">Resume / CV Link</label><input id="docResumeUrl" type="url" placeholder="https://drive.google.com/..." value="' + escapeHtml(docs.resumeUrl || '') + '" class="w-full bg-white border border-neutral-300 rounded-lg px-3 py-2 text-xs text-ink outline-none" /></div>' +
                        '<div><label class="block text-[11px] font-medium text-ink mb-1">College ID / Verification Link</label><input id="docCollegeIdUrl" type="url" placeholder="https://drive.google.com/..." value="' + escapeHtml(docs.collegeIdUrl || '') + '" class="w-full bg-white border border-neutral-300 rounded-lg px-3 py-2 text-xs text-ink outline-none" /></div>' +
                        '<div><label class="block text-[11px] font-medium text-ink mb-1">Best Live Project Demo URL</label><input id="docProjectUrl" type="url" placeholder="https://your-project.vercel.app" value="' + escapeHtml(docs.projectDemoUrl || '') + '" class="w-full bg-white border border-neutral-300 rounded-lg px-3 py-2 text-xs text-ink outline-none" /></div>' +
                    '</div>' +

                    '<div class="e-card p-5 space-y-3">' +
                        '<h3 class="text-xs font-semibold text-ink">Role Readiness Commitments</h3>' +
                        renderSwitchRow('sixDayWeek', '6-Day Work Week', 'Monday – Saturday schedule', c.readiness.sixDayWeek, false) +
                        renderSwitchRow('noHolidayPolicy', '3-Week Initial Onboarding', 'No-holiday initial onboarding', c.readiness.noHolidayPolicy, true) +
                        renderSwitchRow('laptopWifi', 'Laptop & Stable Wi-Fi', 'Ready for live screen-share', c.readiness.laptopWifi, true) +
                        renderSwitchRow('remoteDeadlines', 'Remote Task Deadlines', 'Daily remote deliverables', c.readiness.remoteDeadlines, true) +
                    '</div>' +
                '</div>' +

                '<div class="lg:col-span-7 e-card p-5 space-y-4">' +
                    '<div class="flex items-center justify-between gap-2">' +
                        '<h3 class="text-xs font-semibold text-ink">Personal &amp; Portfolio Details</h3>' +
                        '<span class="text-[10px] font-medium px-2 py-0.5 rounded border ' + getStatusBadgeClass(c.profileStatus === 'approved' ? 'Verified' : c.profileStatus) + '">' + escapeHtml((c.profileStatus || 'incomplete').replace('_', ' ')) + '</span>' +
                    '</div>' +
                    '<div class="p-3 rounded-lg bg-canvas border border-line flex items-center justify-between gap-2">' +
                        '<div><div class="text-[10px] text-muted uppercase tracking-wider">Assigned Product Manager</div><div class="text-xs font-semibold text-ink mt-0.5">' + escapeHtml(c.productManager || 'Pending Assignment') + '</div></div>' +
                        '<span class="text-[10px] text-muted border border-line bg-white px-2 py-0.5 rounded">Assigned by Hiring Team</span>' +
                    '</div>' +
                    '<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">' +
                        '<div><label class="block text-[11px] font-medium text-ink mb-1">Full Name</label><input id="profName" type="text" value="' + escapeHtml(c.fullName) + '" class="w-full bg-white border border-neutral-300 rounded-lg px-3 py-2 text-xs text-ink outline-none" /></div>' +
                        '<div><label class="block text-[11px] font-medium text-ink mb-1">Email</label><input id="profEmail" type="email" value="' + escapeHtml(c.email) + '" class="w-full bg-white border border-neutral-300 rounded-lg px-3 py-2 text-xs text-ink outline-none" /></div>' +
                        '<div><label class="block text-[11px] font-medium text-ink mb-1">Phone</label><input id="profPhone" type="text" value="' + escapeHtml(c.phone) + '" class="w-full bg-white border border-neutral-300 rounded-lg px-3 py-2 text-xs text-ink outline-none" /></div>' +
                        '<div><label class="block text-[11px] font-medium text-ink mb-1">City</label><input id="profCity" type="text" value="' + escapeHtml(c.city) + '" class="w-full bg-white border border-neutral-300 rounded-lg px-3 py-2 text-xs text-ink outline-none" /></div>' +
                        '<div><label class="block text-[11px] font-medium text-ink mb-1">GitHub URL</label><input id="profGithub" type="url" value="' + escapeHtml(c.github) + '" class="w-full bg-white border border-neutral-300 rounded-lg px-3 py-2 text-xs text-ink outline-none" /></div>' +
                        '<div><label class="block text-[11px] font-medium text-ink mb-1">LinkedIn URL</label><input id="profLinkedin" type="url" value="' + escapeHtml(c.linkedin) + '" class="w-full bg-white border border-neutral-300 rounded-lg px-3 py-2 text-xs text-ink outline-none" /></div>' +
                    '</div>' +
                    '<div><label class="block text-[11px] font-medium text-ink mb-1">Portfolio URL</label><input id="profPortfolio" type="url" placeholder="https://your-portfolio.dev" value="' + escapeHtml(c.portfolio) + '" class="w-full bg-white border border-neutral-300 rounded-lg px-3 py-2 text-xs text-ink outline-none" /></div>' +
                    '<div><label class="block text-[11px] font-medium text-ink mb-1">Bio</label><textarea id="profBio" rows="3" class="w-full bg-white border border-neutral-300 rounded-lg px-3 py-2 text-xs text-ink outline-none resize-none">' + escapeHtml(c.bio) + '</textarea></div>' +
                    '<div>' +
                        '<label class="block text-[11px] font-medium text-ink mb-2">Skills</label>' +
                        '<div class="flex flex-wrap gap-1.5 mb-2.5">' + skillChips + '</div>' +
                        '<div class="flex gap-2"><input id="newSkillInput" type="text" placeholder="Add a skill..." class="flex-1 bg-white border border-neutral-300 rounded-lg px-3 py-2 text-xs text-ink outline-none" /><button type="button" id="addSkillBtn" class="px-4 py-2 rounded-lg bg-canvas border border-line text-xs font-medium text-ink cursor-pointer">Add</button></div>' +
                    '</div>' +
                    '<button type="button" id="saveProfileBtn" class="w-full py-2.5 px-4 rounded-lg bg-ink hover:bg-neutral-800 text-white text-xs font-medium cursor-pointer">Save Profile &amp; Vault</button>' +
                '</div>' +
            '</div>';

        var avatarInp = document.getElementById('avatarUploadInput');
        if (avatarInp) {
            avatarInp.addEventListener('change', function (e) {
                var file = e.target.files && e.target.files[0];
                if (!file || file.size > 1200000) { if (file) showToast('Pick an image under 1.2 MB.'); return; }
                var reader = new FileReader();
                reader.onload = function () { activeCandidate.avatarDataUrl = reader.result; saveCandidateRecord(); renderVaultProfile(document.getElementById('tabContent')); showToast('Photo updated.'); };
                reader.readAsDataURL(file);
            });
        }
        function addSkill() {
            var val = (document.getElementById('newSkillInput').value || '').trim();
            if (val && activeCandidate.skills.indexOf(val) === -1) {
                activeCandidate.skills.push(val); saveCandidateRecord(); renderVaultProfile(document.getElementById('tabContent'));
            }
        }
        document.getElementById('addSkillBtn').addEventListener('click', addSkill);
        document.getElementById('newSkillInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); addSkill(); } });
        container.querySelectorAll('.remove-skill-btn').forEach(function (btn) {
            btn.addEventListener('click', function () { activeCandidate.skills.splice(Number(btn.getAttribute('data-skill-idx')), 1); saveCandidateRecord(); renderVaultProfile(document.getElementById('tabContent')); });
        });
        container.querySelectorAll('.readiness-switch').forEach(function (sw) {
            sw.addEventListener('click', function () { var k = sw.getAttribute('data-readiness'); activeCandidate.readiness[k] = !activeCandidate.readiness[k]; saveCandidateRecord(); renderVaultProfile(document.getElementById('tabContent')); });
        });
        document.getElementById('saveProfileBtn').addEventListener('click', async function () {
            activeCandidate.fullName = document.getElementById('profName').value.trim() || activeCandidate.fullName;
            activeCandidate.email = document.getElementById('profEmail').value.trim();
            activeCandidate.phone = document.getElementById('profPhone').value.trim();
            activeCandidate.city = document.getElementById('profCity').value.trim();
            activeCandidate.github = document.getElementById('profGithub').value.trim();
            activeCandidate.portfolio = document.getElementById('profPortfolio').value.trim();
            activeCandidate.linkedin = document.getElementById('profLinkedin').value.trim();
            activeCandidate.bio = document.getElementById('profBio').value.trim();
            activeCandidate.documents = Object.assign({}, activeCandidate.documents || {}, {
                resumeUrl: document.getElementById('docResumeUrl').value.trim(),
                collegeIdUrl: document.getElementById('docCollegeIdUrl').value.trim(),
                projectDemoUrl: document.getElementById('docProjectUrl').value.trim(),
                verificationStatus: (activeCandidate.documents && activeCandidate.documents.verificationStatus) || 'Pending Review'
            });
            var pill = document.getElementById('headerCandidatePill');
            if (pill) pill.textContent = activeCandidate.fullName + ' · ' + activeCandidate.cid;
            await saveCandidateRecord(true);
            activeCandidate.profileStatus = 'under_review';
            updateAlertBadge();
            switchTab('journey');
            showToast('Profile submitted for review.');
        });
    }

    function renderSwitchRow(key, title, subtitle, isActive, hasBorder) {
        return '<div class="flex items-center justify-between gap-3 ' + (hasBorder ? 'pt-3 border-t border-line' : '') + '"><div><div class="text-xs font-medium text-ink">' + title + '</div><div class="text-[11px] text-muted">' + subtitle + '</div></div><div data-readiness="' + key + '" class="readiness-switch e-switch ' + (isActive ? 'active' : '') + '"></div></div>';
    }

    /* ---------------------------------------------------------
       TAB 6: HELP DESK (ZERO ADMIN EXPOSURE)
       --------------------------------------------------------- */
    function renderHelpDesk(container) {
        var ticketsHtml = candidateTickets.length
            ? candidateTickets.map(function (t) {
                var created = t.createdAt ? new Date(t.createdAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
                return (
                    '<div class="e-card p-4 space-y-2">' +
                        '<div class="flex items-center justify-between gap-2">' +
                            '<div class="flex items-center gap-2"><span class="text-[10px] font-semibold uppercase px-2 py-0.5 rounded border ' + (t.type === 'complaint' ? 'bg-red-50 text-red-700 border-red-200' : 'bg-neutral-100 text-ink border-line') + '">' + escapeHtml(t.type) + '</span><span class="text-[10px] font-medium px-2 py-0.5 rounded border ' + getStatusBadgeClass(t.status) + '">' + escapeHtml(t.status.replace('_', ' ')) + '</span></div>' +
                            '<span class="text-[11px] text-muted tabular-nums">' + escapeHtml(created) + '</span>' +
                        '</div>' +
                        '<div class="text-xs font-semibold text-ink">' + escapeHtml(t.subject) + '</div>' +
                        '<p class="text-xs text-muted leading-relaxed">' + escapeHtml(t.message) + '</p>' +
                        (t.adminReply
                            ? '<div class="p-3 rounded-lg bg-canvas border border-line space-y-1"><div class="text-[10px] font-semibold uppercase tracking-wider text-emerald-700">Hiring Team Response</div><p class="text-xs text-ink leading-relaxed">' + escapeHtml(t.adminReply) + '</p></div>'
                            : '<div class="text-[11px] text-subtle">Awaiting response from Hiring Support Team</div>') +
                    '</div>'
                );
            }).join('')
            : '<div class="e-card p-6 text-center text-xs text-muted">No queries or complaints submitted yet.</div>';

        container.innerHTML =
            '<div class="grid grid-cols-1 lg:grid-cols-12 gap-5">' +
                '<div class="lg:col-span-5 e-card p-5 space-y-4 h-fit">' +
                    '<div><h2 class="text-sm font-semibold text-ink">Hiring Support Desk</h2><p class="text-xs text-muted mt-0.5">Raise a query or complaint directly to our hiring team.</p></div>' +
                    '<div class="grid grid-cols-2 gap-1 p-1 rounded-lg bg-canvas border border-line">' +
                        '<button type="button" id="typeQueryBtn" class="py-1.5 rounded-md text-xs font-medium cursor-pointer ' + (supportFormType === 'query' ? 'bg-ink text-white' : 'text-muted') + '">Raise Query</button>' +
                        '<button type="button" id="typeComplaintBtn" class="py-1.5 rounded-md text-xs font-medium cursor-pointer ' + (supportFormType === 'complaint' ? 'bg-red-700 text-white' : 'text-muted') + '">Raise Complaint</button>' +
                    '</div>' +
                    '<div><label class="block text-xs font-medium text-ink mb-1">Category</label><select id="ticketCatSel" class="w-full bg-white border border-neutral-300 rounded-lg px-3 py-2 text-xs text-ink outline-none">' +
                        ['Scheduling', 'Technical Setup', 'Evaluation', 'Role Terms', 'Other'].map(function (cat) { return '<option value="' + cat + '"' + (supportCategory === cat ? ' selected' : '') + '>' + cat + '</option>'; }).join('') +
                    '</select></div>' +
                    '<div><label class="block text-xs font-medium text-ink mb-1">Subject</label><input id="ticketSubjectInput" type="text" placeholder="Short summary..." class="w-full bg-white border border-neutral-300 rounded-lg px-3 py-2 text-xs text-ink outline-none" /></div>' +
                    '<div><label class="block text-xs font-medium text-ink mb-1">Details</label><textarea id="ticketMessageInput" rows="4" placeholder="Describe your ' + supportFormType + '..." class="w-full bg-white border border-neutral-300 rounded-lg px-3 py-2 text-xs text-ink outline-none resize-none"></textarea></div>' +
                    '<button type="button" id="submitTicketBtn" class="w-full py-2.5 rounded-lg bg-ink hover:bg-neutral-800 text-white text-xs font-medium cursor-pointer">' + (supportFormType === 'complaint' ? 'Submit Complaint' : 'Submit Query') + '</button>' +
                '</div>' +
                '<div class="lg:col-span-7 space-y-3">' +
                    '<div class="flex items-center justify-between px-1"><h3 class="text-xs font-semibold text-ink">Your Tickets (' + candidateTickets.length + ')</h3><button type="button" id="refreshTicketsBtn" class="text-xs font-medium text-muted hover:text-ink cursor-pointer">Refresh</button></div>' +
                    ticketsHtml +
                '</div>' +
            '</div>';

        document.getElementById('typeQueryBtn').addEventListener('click', function () { supportFormType = 'query'; renderHelpDesk(document.getElementById('tabContent')); });
        document.getElementById('typeComplaintBtn').addEventListener('click', function () { supportFormType = 'complaint'; renderHelpDesk(document.getElementById('tabContent')); });
        document.getElementById('ticketCatSel').addEventListener('change', function (e) { supportCategory = e.target.value; });
        document.getElementById('refreshTicketsBtn').addEventListener('click', async function () { await refreshCandidateData(); renderHelpDesk(document.getElementById('tabContent')); showToast('Refreshed.'); });
        document.getElementById('submitTicketBtn').addEventListener('click', async function () {
            var subject = (document.getElementById('ticketSubjectInput').value || '').trim();
            var message = (document.getElementById('ticketMessageInput').value || '').trim();
            if (!subject || !message) { showToast('Enter subject and details.'); return; }
            try {
                var res = await apiJson('/api/tickets', {
                    method: 'POST',
                    body: JSON.stringify({ cid: activeCID, type: supportFormType, subject: '[' + supportCategory + '] ' + subject, message: message })
                });
                if (res && res.ticket) candidateTickets.unshift(res.ticket);
                renderHelpDesk(document.getElementById('tabContent'));
                showToast('Submitted to Hiring Support Team.');
            } catch (err) { showToast('Submission failed.'); }
        });
    }

    async function loadPortalSettings() {
        try {
            var res = await apiJson('/api/portal-settings');
            if (res && res.settings) {
                portalSettings = Object.assign({}, portalSettings, res.settings);
                applyPortalSettings();
            }
        } catch (e) {}
    }

    function applyPortalSettings() {
        var s = portalSettings || {};
        var setTxt = function (id, val) { var el = document.getElementById(id); if (el && val) el.textContent = val; };
        setTxt('loginBrandWordmark', s.brandName);
        setTxt('loginPortalBadge', s.portalTitle);
        setTxt('loginTitleEl', s.loginTitle);
        setTxt('loginSubtitleEl', s.loginSubtitle);
        setTxt('appBrandWordmark', s.brandName);
        setTxt('appPortalBadge', s.portalTitle);
        var bar = document.getElementById('portalAnnouncementBar');
        if (bar) {
            if (s.announcementBanner && s.announcementBanner.trim()) {
                bar.textContent = s.announcementBanner.trim();
                bar.classList.remove('hidden');
            } else {
                bar.textContent = '';
                bar.classList.add('hidden');
            }
        }
    }

    /* ---------------------------------------------------------
       9. HIDDEN OPERATIONS CONSOLE (#adminShell)
       --------------------------------------------------------- */
    async function loadAndRenderAdmin() {
        try {
            adminOverview = await apiJson('/api/admin/overview', { headers: { 'x-admin-token': adminToken } });
            if (adminOverview && adminOverview.portalSettings) {
                portalSettings = Object.assign({}, portalSettings, adminOverview.portalSettings);
                applyPortalSettings();
            }
            renderAdminConsole();
        } catch (err) { showToast('Session expired.'); signOutAll(); }
    }

    function renderAdminConsole() {
        var container = document.getElementById('adminContent');
        if (!container) return;
        var cands = adminOverview.candidates || [];
        var slots = adminOverview.slots || [];
        var tickets = adminOverview.tickets || [];
        var pmAlerts = adminOverview.pmAlerts || [];
        var ps = Object.assign({}, portalSettings, adminOverview.portalSettings || {});
        var bookedCount = slots.filter(function (s) { return Boolean(s.bookedByCid); }).length;

        var navHtml =
            '<div class="flex flex-wrap items-center justify-between gap-3">' +
                '<div class="flex flex-wrap gap-1.5 bg-white border border-line rounded-lg p-1 w-full sm:w-auto">' +
                    [
                        { id: 'candidates', label: 'Candidates (' + cands.length + ')' },
                        { id: 'alerts', label: 'PM Alerts (' + pmAlerts.length + ')' },
                        { id: 'slots', label: 'Slots (' + slots.length + ')' },
                        { id: 'tickets', label: 'Tickets (' + tickets.length + ')' },
                        { id: 'content', label: 'CMS' }
                    ].map(function (t) {
                        var active = adminSubTab === t.id;
                        return '<button type="button" data-admin-tab="' + t.id + '" class="admin-subtab-btn px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ' + (active ? 'bg-ink text-white' : 'text-muted hover:text-ink') + '">' + t.label + '</button>';
                    }).join('') +
                '</div>' +
            '</div>';

        var statsHtml =
            '<div class="e-card grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-line">' +
                '<div class="p-4"><div class="text-[11px] text-muted">Candidates / Employees</div><div class="text-xl font-semibold mt-1">' + cands.length + '</div></div>' +
                '<div class="p-4"><div class="text-[11px] text-muted">Round 2 Booked</div><div class="text-xl font-semibold mt-1">' + bookedCount + ' / ' + slots.length + '</div></div>' +
                '<div class="p-4"><div class="text-[11px] text-muted">Open Queries</div><div class="text-xl font-semibold mt-1">' + tickets.filter(function (t) { return t.type === 'query' && t.status !== 'resolved'; }).length + '</div></div>' +
                '<div class="p-4"><div class="text-[11px] text-muted">Open Complaints</div><div class="text-xl font-semibold mt-1">' + tickets.filter(function (t) { return t.type === 'complaint' && t.status !== 'resolved'; }).length + '</div></div>' +
            '</div>';

        var bodyHtml = '';

        if (adminSubTab === 'candidates') {
            var q = (adminSearchQuery || '').trim().toLowerCase();
            var filteredCands = cands.filter(function (c) {
                if (!q) return true;
                return String(c.cid).toLowerCase().indexOf(q) !== -1 ||
                    String(c.fullName || '').toLowerCase().indexOf(q) !== -1 ||
                    String(c.role || '').toLowerCase().indexOf(q) !== -1;
            });

            var roundOpts = ['Cleared', 'Scheduled', 'Yet to Schedule', 'Upcoming', 'Under Review', 'Pending', 'Offered', 'Not Selected'];
            var docOpts = ['Pending Review', 'Verified', 'Re-upload Needed'];
            var profOpts = ['incomplete', 'under_review', 'approved', 'changes_requested'];

            var addCandFormHtml =
                '<details class="e-card p-4">' +
                    '<summary class="text-xs font-semibold text-ink cursor-pointer select-none">+ Add New Candidate / Employee</summary>' +
                    '<div class="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 mt-3 pt-3 border-t border-line">' +
                        '<input id="newCandCid" type="text" placeholder="CID (e.g. 241005)" class="bg-white border border-neutral-300 rounded-lg px-2.5 py-1.5 text-xs outline-none" />' +
                        '<input id="newCandPass" type="text" placeholder="Password" class="bg-white border border-neutral-300 rounded-lg px-2.5 py-1.5 text-xs outline-none" />' +
                        '<input id="newCandName" type="text" placeholder="Full Name" class="bg-white border border-neutral-300 rounded-lg px-2.5 py-1.5 text-xs outline-none" />' +
                        '<input id="newCandRole" type="text" value="Full-Stack Engineering Intern" placeholder="Role" class="bg-white border border-neutral-300 rounded-lg px-2.5 py-1.5 text-xs outline-none" />' +
                        '<input id="newCandGpa" type="number" step="0.01" value="7.50" placeholder="Calibrated GPA" class="bg-white border border-neutral-300 rounded-lg px-2.5 py-1.5 text-xs outline-none" />' +
                        '<input id="newCandGrade" type="text" value="B+" placeholder="Grade (e.g. A, B+)" class="bg-white border border-neutral-300 rounded-lg px-2.5 py-1.5 text-xs outline-none" />' +
                        '<input id="newCandPm" type="text" placeholder="Product Manager (optional)" class="bg-white border border-neutral-300 rounded-lg px-2.5 py-1.5 text-xs outline-none" />' +
                        '<button type="button" id="adminCreateCandBtn" class="px-4 py-1.5 rounded-lg bg-ink text-white text-xs font-medium cursor-pointer">Create Candidate</button>' +
                    '</div>' +
                '</details>';

            var searchHtml =
                '<div class="flex items-center gap-2">' +
                    '<input id="adminCandSearch" type="text" value="' + escapeHtml(adminSearchQuery) + '" placeholder="Search by CID, Name, or Role..." class="w-full sm:max-w-xs bg-white border border-neutral-300 rounded-lg px-3 py-1.5 text-xs outline-none" />' +
                '</div>';

            var candCardsHtml = filteredCands.map(function (c) {
                var bookedSlot = slots.find(function (s) { return s.bookedByCid === c.cid; });
                var docs = c.documents || {};
                function makeSel(f, v) {
                    return '<select data-cid="' + escapeHtml(c.cid) + '" data-field="' + f + '" class="admin-status-sel w-full bg-white border border-neutral-300 rounded-lg px-2 py-1.5 text-xs text-ink outline-none">' +
                        roundOpts.map(function (o) { return '<option value="' + o + '"' + (v === o ? ' selected' : '') + '>' + o + '</option>'; }).join('') + '</select>';
                }
                var deadlineVal = c.round2DeadlineAt ? String(c.round2DeadlineAt).slice(0, 16) : '';
                return (
                    '<div class="e-card p-5 space-y-4">' +
                        '<div class="flex flex-wrap items-center justify-between gap-2">' +
                            '<div><h3 class="text-sm font-semibold text-ink">' + escapeHtml(c.fullName) + ' (CID ' + escapeHtml(c.cid) + ')</h3><p class="text-xs text-muted">Role: ' + escapeHtml(c.role) + ' &middot; GPA: ' + Number(c.calibratedGpa || 0).toFixed(3) + ' &middot; Profile ' + getProfileCompleteness(c).pct + '%</p></div>' +
                            '<div class="flex items-center gap-2">' +
                                '<div class="px-2.5 py-1 rounded border text-xs font-medium ' + (bookedSlot ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-amber-50 text-amber-700 border-amber-200') + '">' + (bookedSlot ? 'Slot: ' + escapeHtml(bookedSlot.slotLabel) + ' (' + escapeHtml(bookedSlot.timeWindow) + ')' : 'No Slot Booked') + '</div>' +
                                '<button type="button" data-del-cid="' + escapeHtml(c.cid) + '" class="admin-del-cand-btn px-2.5 py-1 rounded border border-red-200 bg-red-50 text-red-700 text-xs font-medium cursor-pointer">Delete</button>' +
                            '</div>' +
                        '</div>' +

                        '<div class="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 p-3 rounded-lg bg-canvas border border-line">' +
                            '<div><label class="block text-[10px] text-muted mb-1">CID</label><input type="text" id="adminCid-' + escapeHtml(c.cid) + '" value="' + escapeHtml(c.cid) + '" class="w-full bg-white border border-neutral-300 rounded-lg px-2 py-1.5 text-xs font-mono outline-none" /></div>' +
                            '<div><label class="block text-[10px] text-muted mb-1">Password</label><input type="text" id="adminPass-' + escapeHtml(c.cid) + '" value="' + escapeHtml(c.password || '') + '" class="w-full bg-white border border-neutral-300 rounded-lg px-2 py-1.5 text-xs font-mono outline-none" /></div>' +
                            '<div class="col-span-2"><label class="block text-[10px] text-muted mb-1">Full Name</label><input type="text" id="adminName-' + escapeHtml(c.cid) + '" value="' + escapeHtml(c.fullName || '') + '" class="w-full bg-white border border-neutral-300 rounded-lg px-2 py-1.5 text-xs outline-none" /></div>' +
                            '<div class="col-span-2"><label class="block text-[10px] text-muted mb-1">Role / Title</label><input type="text" id="adminRole-' + escapeHtml(c.cid) + '" value="' + escapeHtml(c.role || '') + '" class="w-full bg-white border border-neutral-300 rounded-lg px-2 py-1.5 text-xs outline-none" /></div>' +
                            '<div><label class="block text-[10px] text-muted mb-1">Cal. GPA / Grade</label><div class="flex gap-1"><input type="number" step="0.001" id="adminGpa-' + escapeHtml(c.cid) + '" value="' + Number(c.calibratedGpa || 0) + '" class="w-2/3 bg-white border border-neutral-300 rounded-lg px-1.5 py-1.5 text-xs outline-none" /><input type="text" id="adminGrade-' + escapeHtml(c.cid) + '" value="' + escapeHtml(c.grade || '') + '" class="w-1/3 bg-white border border-neutral-300 rounded-lg px-1.5 py-1.5 text-xs outline-none" /></div></div>' +
                        '</div>' +

                        '<div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">' +
                            '<div><label class="block text-[10px] text-muted mb-1">Profile Review</label><select id="adminProfStatus-' + escapeHtml(c.cid) + '" class="w-full bg-white border border-neutral-300 rounded-lg px-2 py-1.5 text-xs text-ink outline-none">' + profOpts.map(function (o) { return '<option value="' + o + '"' + ((c.profileStatus || 'incomplete') === o ? ' selected' : '') + '>' + o.replace('_', ' ') + '</option>'; }).join('') + '</select></div>' +
                            '<div><label class="block text-[10px] text-muted mb-1">Round 1</label>' + makeSel('round1Status', c.round1Status) + '</div>' +
                            '<div><label class="block text-[10px] text-muted mb-1">Round 2</label>' + makeSel('round2Status', c.round2Status) + '</div>' +
                            '<div><label class="block text-[10px] text-muted mb-1">Round 3</label>' + makeSel('round3Status', c.round3Status) + '</div>' +
                            '<div><label class="block text-[10px] text-muted mb-1">Offer</label>' + makeSel('offerStatus', c.offerStatus) + '</div>' +
                            '<div><label class="block text-[10px] text-muted mb-1">Vault</label><select id="adminDocStatus-' + escapeHtml(c.cid) + '" class="w-full bg-white border border-neutral-300 rounded-lg px-2 py-1.5 text-xs text-ink outline-none">' + docOpts.map(function (o) { return '<option value="' + o + '"' + ((docs.verificationStatus || 'Pending Review') === o ? ' selected' : '') + '>' + o + '</option>'; }).join('') + '</select></div>' +
                        '</div>' +

                        '<div class="grid grid-cols-1 sm:grid-cols-3 gap-2">' +
                            '<input type="text" id="adminEmail-' + escapeHtml(c.cid) + '" value="' + escapeHtml(c.email || '') + '" placeholder="Email" class="bg-white border border-neutral-300 rounded-lg px-2.5 py-1.5 text-xs outline-none" />' +
                            '<input type="text" id="adminPhone-' + escapeHtml(c.cid) + '" value="' + escapeHtml(c.phone || '') + '" placeholder="Phone" class="bg-white border border-neutral-300 rounded-lg px-2.5 py-1.5 text-xs outline-none" />' +
                            '<input type="text" id="adminSkills-' + escapeHtml(c.cid) + '" value="' + escapeHtml((c.skills || []).join(', ')) + '" placeholder="Skills (comma-separated)" class="bg-white border border-neutral-300 rounded-lg px-2.5 py-1.5 text-xs outline-none" />' +
                        '</div>' +

                        '<details class="rounded-lg bg-canvas border border-line p-2.5">' +
                            '<summary class="text-[11px] font-medium text-ink cursor-pointer select-none">More Profile, Links &amp; Practical GPA</summary>' +
                            '<div class="grid grid-cols-1 sm:grid-cols-3 gap-2 mt-2.5">' +
                                '<input type="text" id="adminCity-' + escapeHtml(c.cid) + '" value="' + escapeHtml(c.city || '') + '" placeholder="City" class="bg-white border border-neutral-300 rounded-lg px-2.5 py-1.5 text-xs outline-none" />' +
                                '<input type="number" step="0.01" id="adminPracGpa-' + escapeHtml(c.cid) + '" value="' + Number(c.practicalGpa || 0) + '" placeholder="Practical GPA" class="bg-white border border-neutral-300 rounded-lg px-2.5 py-1.5 text-xs outline-none" />' +
                                '<input type="text" id="adminGithub-' + escapeHtml(c.cid) + '" value="' + escapeHtml(c.github || '') + '" placeholder="GitHub URL" class="bg-white border border-neutral-300 rounded-lg px-2.5 py-1.5 text-xs outline-none" />' +
                                '<input type="text" id="adminLinkedin-' + escapeHtml(c.cid) + '" value="' + escapeHtml(c.linkedin || '') + '" placeholder="LinkedIn URL" class="bg-white border border-neutral-300 rounded-lg px-2.5 py-1.5 text-xs outline-none" />' +
                                '<input type="text" id="adminPortfolio-' + escapeHtml(c.cid) + '" value="' + escapeHtml(c.portfolio || '') + '" placeholder="Portfolio URL" class="sm:col-span-2 bg-white border border-neutral-300 rounded-lg px-2.5 py-1.5 text-xs outline-none" />' +
                                '<textarea id="adminBio-' + escapeHtml(c.cid) + '" rows="2" placeholder="Bio / Summary..." class="sm:col-span-3 bg-white border border-neutral-300 rounded-lg px-2.5 py-1.5 text-xs outline-none">' + escapeHtml(c.bio || '') + '</textarea>' +
                            '</div>' +
                        '</details>' +

                        (docs.resumeUrl || docs.collegeIdUrl || docs.projectDemoUrl
                            ? '<div class="flex flex-wrap gap-2 text-[11px]">' +
                                  (docs.resumeUrl ? '<a href="' + escapeHtml(docs.resumeUrl) + '" target="_blank" class="px-2.5 py-1 rounded bg-canvas border border-line text-ink hover:underline">Resume</a>' : '') +
                                  (docs.collegeIdUrl ? '<a href="' + escapeHtml(docs.collegeIdUrl) + '" target="_blank" class="px-2.5 py-1 rounded bg-canvas border border-line text-ink hover:underline">College ID</a>' : '') +
                                  (docs.projectDemoUrl ? '<a href="' + escapeHtml(docs.projectDemoUrl) + '" target="_blank" class="px-2.5 py-1 rounded bg-canvas border border-line text-ink hover:underline">Project Demo</a>' : '') +
                              '</div>'
                            : '') +

                        '<div class="grid grid-cols-1 sm:grid-cols-12 gap-2">' +
                            '<input type="text" id="adminPm-' + escapeHtml(c.cid) + '" value="' + escapeHtml(c.productManager || '') + '" placeholder="Product Manager Name..." class="sm:col-span-3 bg-white border border-neutral-300 rounded-lg px-3 py-1.5 text-xs outline-none" />' +
                            '<input type="text" id="adminRemarks-' + escapeHtml(c.cid) + '" value="' + escapeHtml(c.adminRemarks || '') + '" placeholder="Hiring team note..." class="sm:col-span-4 bg-white border border-neutral-300 rounded-lg px-3 py-1.5 text-xs outline-none" />' +
                            '<input type="datetime-local" id="adminDeadline-' + escapeHtml(c.cid) + '" value="' + escapeHtml(deadlineVal) + '" title="Round 2 Deadline" class="sm:col-span-3 bg-white border border-neutral-300 rounded-lg px-2 py-1.5 text-xs outline-none" />' +
                            '<button type="button" data-cid="' + escapeHtml(c.cid) + '" class="admin-save-cand-btn sm:col-span-2 px-4 py-1.5 rounded-lg bg-ink text-white text-xs font-medium cursor-pointer">Save All</button>' +
                        '</div>' +
                    '</div>'
                );
            }).join('');

            bodyHtml = addCandFormHtml + searchHtml + (candCardsHtml || '<div class="e-card p-6 text-center text-xs text-muted">No matching candidates found.</div>');
        } else if (adminSubTab === 'alerts') {
            var candTargetOpts = '<option value="">All Candidates (Broadcast)</option>' + cands.map(function (c) {
                return '<option value="' + escapeHtml(c.cid) + '">' + escapeHtml(c.fullName) + ' (CID ' + escapeHtml(c.cid) + ')' + (c.productManager ? ' — PM: ' + escapeHtml(c.productManager) : '') + '</option>';
            }).join('');
            bodyHtml =
                '<div class="grid grid-cols-1 lg:grid-cols-12 gap-5">' +
                    '<div class="lg:col-span-5">' +
                        '<div class="e-card p-4 sm:p-5 space-y-3">' +
                            '<div><h2 class="text-sm font-semibold text-ink">Send Forced PM Alert</h2><p class="text-[11px] text-muted mt-0.5">Employee/Candidate ke screen par Product Manager ki taraf se forced popup dikhega — bina answer diye band nahi hoga.</p></div>' +
                            '<div><label class="block text-[11px] font-medium text-muted mb-1">Target Candidate</label><select id="pmAlertTarget" class="w-full border border-neutral-300 rounded-lg px-2.5 py-1.5 text-xs bg-white outline-none">' + candTargetOpts + '</select></div>' +
                            '<div><label class="block text-[11px] font-medium text-muted mb-1">Product Manager Name</label><input id="pmAlertSender" type="text" value="Product Manager" placeholder="e.g. Rohan Mehta" class="w-full border border-neutral-300 rounded-lg px-2.5 py-1.5 text-xs outline-none" /></div>' +
                            '<div><label class="block text-[11px] font-medium text-muted mb-1">Alert Title</label><input id="pmAlertTitle" type="text" placeholder="e.g. Confirm your Round 2 Availability" class="w-full border border-neutral-300 rounded-lg px-2.5 py-1.5 text-xs outline-none" /></div>' +
                            '<div><label class="block text-[11px] font-medium text-muted mb-1">Message / Question for Employee</label><textarea id="pmAlertMessage" rows="3" placeholder="Write the mandatory question or instruction..." class="w-full border border-neutral-300 rounded-lg px-2.5 py-1.5 text-xs outline-none"></textarea></div>' +
                            '<button type="button" id="adminSendAlertBtn" class="w-full py-2 rounded-lg bg-ink text-white text-xs font-medium cursor-pointer">Send Forced PM Alert</button>' +
                        '</div>' +
                    '</div>' +
                    '<div class="lg:col-span-7 space-y-3">' +
                        (pmAlerts.length ? pmAlerts.map(function (a) {
                            var targetLabel = a.targetCid ? (escapeHtml(a.targetName || a.targetCid) + ' (' + escapeHtml(a.targetCid) + ')') : 'All Candidates';
                            var respHtml = a.responses && a.responses.length
                                ? '<div class="space-y-1.5 pt-2 border-t border-line">' +
                                      '<div class="text-[10px] font-semibold uppercase text-emerald-700">Responses (' + a.responses.length + ')</div>' +
                                      a.responses.map(function (r) {
                                          var dt = r.respondedAt ? new Date(r.respondedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
                                          return '<div class="p-2.5 rounded-lg bg-canvas border border-line text-xs"><div class="flex justify-between gap-2"><span class="font-semibold text-ink">' + escapeHtml(r.candidateName) + ' (' + escapeHtml(r.cid) + ')</span><span class="text-[10px] text-muted">' + escapeHtml(dt) + '</span></div><p class="text-muted mt-1">' + escapeHtml(r.answer) + '</p></div>';
                                      }).join('') +
                                  '</div>'
                                : '<div class="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">Pending response from candidate(s)</div>';
                            return '<div class="e-card p-4 space-y-2.5">' +
                                '<div class="flex items-start justify-between gap-2">' +
                                    '<div><div class="text-[11px] text-muted">From: <strong class="text-ink">' + escapeHtml(a.pmName) + '</strong> &middot; To: <strong class="text-ink">' + targetLabel + '</strong></div><div class="text-xs font-semibold text-ink mt-0.5">' + escapeHtml(a.title) + '</div></div>' +
                                    '<button type="button" data-del-alert="' + a.id + '" class="admin-del-alert-btn px-2 py-0.5 rounded border border-red-200 bg-red-50 text-red-700 text-[11px] cursor-pointer">Delete</button>' +
                                '</div>' +
                                '<p class="text-xs text-muted whitespace-pre-wrap">' + escapeHtml(a.message) + '</p>' +
                                respHtml +
                            '</div>';
                        }).join('') : '<div class="e-card p-6 text-center text-xs text-muted">No PM alerts sent yet.</div>') +
                    '</div>' +
                '</div>';
        } else if (adminSubTab === 'slots') {
            bodyHtml =
                '<div class="grid grid-cols-1 lg:grid-cols-12 gap-5">' +
                    '<div class="lg:col-span-4">' +
                        '<div class="e-card p-4 space-y-2.5">' +
                            '<div class="text-xs font-semibold">Add Interview Slot</div>' +
                            '<div class="grid grid-cols-2 gap-2"><input id="newSlotDate" type="date" value="2026-12-13" class="border border-neutral-300 rounded-lg px-2.5 py-1.5 text-xs" /><input id="newSlotLabel" type="text" placeholder="Sun, 13 Dec 2026" class="border border-neutral-300 rounded-lg px-2.5 py-1.5 text-xs" /></div>' +
                            '<input id="newSlotTime" type="text" placeholder="05:00 PM – 06:00 PM IST" class="w-full border border-neutral-300 rounded-lg px-2.5 py-1.5 text-xs" />' +
                            '<input id="newSlotInterviewer" type="text" value="Vforever Tech Panel" placeholder="Interviewer" class="w-full border border-neutral-300 rounded-lg px-2.5 py-1.5 text-xs" />' +
                            '<input id="newSlotMeet" type="url" placeholder="Meeting Link (optional)" class="w-full border border-neutral-300 rounded-lg px-2.5 py-1.5 text-xs" />' +
                            '<button type="button" id="adminAddSlotBtn" class="w-full py-2 rounded-lg bg-ink text-white text-xs font-medium cursor-pointer">Add Slot</button>' +
                        '</div>' +
                    '</div>' +
                    '<div class="lg:col-span-8 space-y-3">' +
                        slots.map(function (s) {
                            var assignOpts = '<option value="">-- Unassigned (Available) --</option>' + cands.map(function (c) {
                                return '<option value="' + escapeHtml(c.cid) + '"' + (s.bookedByCid === c.cid ? ' selected' : '') + '>' + escapeHtml(c.fullName) + ' (' + escapeHtml(c.cid) + ')</option>';
                            }).join('');
                            return '<div class="e-card p-4 space-y-2.5">' +
                                '<div class="grid grid-cols-1 sm:grid-cols-3 gap-2">' +
                                    '<input id="slotLabel-' + s.id + '" type="text" value="' + escapeHtml(s.slotLabel) + '" placeholder="Label" class="border border-neutral-300 rounded-lg px-2.5 py-1.5 text-xs" />' +
                                    '<input id="slotTime-' + s.id + '" type="text" value="' + escapeHtml(s.timeWindow) + '" placeholder="Time Window" class="border border-neutral-300 rounded-lg px-2.5 py-1.5 text-xs" />' +
                                    '<input id="slotInt-' + s.id + '" type="text" value="' + escapeHtml(s.interviewer || '') + '" placeholder="Interviewer" class="border border-neutral-300 rounded-lg px-2.5 py-1.5 text-xs" />' +
                                '</div>' +
                                '<div class="grid grid-cols-1 sm:grid-cols-12 gap-2">' +
                                    '<input id="slotMeet-' + s.id + '" type="url" value="' + escapeHtml(s.meetingLink || '') + '" placeholder="Meeting Link" class="sm:col-span-5 border border-neutral-300 rounded-lg px-2.5 py-1.5 text-xs" />' +
                                    '<select id="slotAssign-' + s.id + '" class="sm:col-span-4 border border-neutral-300 rounded-lg px-2 py-1.5 text-xs">' + assignOpts + '</select>' +
                                    '<button type="button" data-save-slot="' + s.id + '" class="admin-save-slot-btn sm:col-span-2 px-3 py-1.5 rounded-lg bg-ink text-white text-xs font-medium cursor-pointer">Save</button>' +
                                    '<button type="button" data-del-slot="' + s.id + '" class="admin-del-slot-btn sm:col-span-1 px-2 py-1.5 rounded-lg border border-red-200 bg-red-50 text-red-700 text-xs cursor-pointer">Del</button>' +
                                '</div>' +
                            '</div>';
                        }).join('') +
                    '</div>' +
                '</div>';
        } else if (adminSubTab === 'tickets') {
            var filteredTickets = tickets.filter(function (t) {
                if (adminTicketFilter === 'query') return t.type === 'query';
                if (adminTicketFilter === 'complaint') return t.type === 'complaint';
                if (adminTicketFilter === 'open') return t.status !== 'resolved';
                return true;
            });
            bodyHtml =
                '<div class="space-y-3">' +
                    '<div class="flex items-center justify-between"><h2 class="text-xs font-semibold uppercase text-muted">Support Inbox</h2><div class="flex gap-1">' +
                        ['all', 'query', 'complaint', 'open'].map(function (f) { return '<button type="button" data-tfilter="' + f + '" class="admin-tfilter-btn px-2.5 py-1 rounded text-[11px] font-medium border cursor-pointer ' + (adminTicketFilter === f ? 'bg-ink text-white border-ink' : 'bg-white text-muted border-line') + '">' + f.toUpperCase() + '</button>'; }).join('') +
                    '</div></div>' +
                    (filteredTickets.length ? filteredTickets.map(function (t) {
                        return '<div class="e-card p-4 space-y-2.5"><div class="flex justify-between items-center gap-2"><span class="text-xs font-semibold">' + escapeHtml(t.candidateName) + ' (' + escapeHtml(t.cid) + ') &middot; ' + escapeHtml(t.type.toUpperCase()) + '</span><div class="flex items-center gap-2"><select id="tStatus-' + t.id + '" class="border border-neutral-300 rounded px-2 py-0.5 text-[11px]"><option value="open"' + (t.status === 'open' ? ' selected' : '') + '>Open</option><option value="in_progress"' + (t.status === 'in_progress' ? ' selected' : '') + '>In Progress</option><option value="resolved"' + (t.status === 'resolved' ? ' selected' : '') + '>Resolved</option></select><button type="button" data-del-ticket="' + t.id + '" class="admin-del-ticket-btn px-2 py-0.5 rounded border border-red-200 bg-red-50 text-red-700 text-[11px] cursor-pointer">Delete</button></div></div><div class="text-xs font-medium">' + escapeHtml(t.subject) + '</div><p class="text-xs text-muted">' + escapeHtml(t.message) + '</p><div class="flex gap-2"><input type="text" id="tReply-' + t.id + '" value="' + escapeHtml(t.adminReply || '') + '" placeholder="Official response..." class="flex-1 border border-neutral-300 rounded-lg px-3 py-1.5 text-xs outline-none" /><button type="button" data-tid="' + t.id + '" class="admin-reply-btn px-3.5 py-1.5 rounded-lg bg-ink text-white text-xs font-medium cursor-pointer">Send</button></div></div>';
                    }).join('') : '<div class="e-card p-5 text-center text-xs text-muted">No tickets.</div>') +
                '</div>';
        } else if (adminSubTab === 'content') {
            bodyHtml =
                '<div class="e-card p-5 space-y-4 max-w-3xl">' +
                    '<div><h2 class="text-sm font-semibold text-ink">Portal Content &amp; Branding (Database Synced)</h2><p class="text-xs text-muted mt-0.5">Yahan se aap live site ka content, login text, aur announcement banner database mein save karke turant update kar sakte hain.</p></div>' +
                    '<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">' +
                        '<div><label class="block text-[11px] font-medium text-muted mb-1">Brand Name</label><input id="cmsBrandName" type="text" value="' + escapeHtml(ps.brandName || '') + '" class="w-full border border-neutral-300 rounded-lg px-3 py-1.5 text-xs outline-none" /></div>' +
                        '<div><label class="block text-[11px] font-medium text-muted mb-1">Portal Badge / Title</label><input id="cmsPortalTitle" type="text" value="' + escapeHtml(ps.portalTitle || '') + '" class="w-full border border-neutral-300 rounded-lg px-3 py-1.5 text-xs outline-none" /></div>' +
                        '<div class="sm:col-span-2"><label class="block text-[11px] font-medium text-muted mb-1">Login Heading</label><input id="cmsLoginTitle" type="text" value="' + escapeHtml(ps.loginTitle || '') + '" class="w-full border border-neutral-300 rounded-lg px-3 py-1.5 text-xs outline-none" /></div>' +
                        '<div class="sm:col-span-2"><label class="block text-[11px] font-medium text-muted mb-1">Login Subtitle</label><textarea id="cmsLoginSubtitle" rows="2" class="w-full border border-neutral-300 rounded-lg px-3 py-1.5 text-xs outline-none">' + escapeHtml(ps.loginSubtitle || '') + '</textarea></div>' +
                        '<div class="sm:col-span-2"><label class="block text-[11px] font-medium text-muted mb-1">Live Announcement Banner (khali chhodne par hide rahega)</label><input id="cmsBanner" type="text" value="' + escapeHtml(ps.announcementBanner || '') + '" placeholder="e.g. Round 2 slots open till 14 Dec!" class="w-full border border-neutral-300 rounded-lg px-3 py-1.5 text-xs outline-none" /></div>' +
                        '<div class="sm:col-span-2"><label class="block text-[11px] font-medium text-muted mb-1">Round 2 Instructions</label><textarea id="cmsRound2Instr" rows="2" class="w-full border border-neutral-300 rounded-lg px-3 py-1.5 text-xs outline-none">' + escapeHtml(ps.round2Instructions || '') + '</textarea></div>' +
                        '<div class="sm:col-span-2"><label class="block text-[11px] font-medium text-muted mb-1">Support Desk Note</label><textarea id="cmsSupportNote" rows="2" class="w-full border border-neutral-300 rounded-lg px-3 py-1.5 text-xs outline-none">' + escapeHtml(ps.supportNote || '') + '</textarea></div>' +
                        '<div class="sm:col-span-2"><label class="block text-[11px] font-medium text-muted mb-1">Footer Note</label><input id="cmsFooterNote" type="text" value="' + escapeHtml(ps.footerNote || '') + '" class="w-full border border-neutral-300 rounded-lg px-3 py-1.5 text-xs outline-none" /></div>' +
                    '</div>' +
                    '<button type="button" id="adminSaveCmsBtn" class="px-5 py-2 rounded-lg bg-ink text-white text-xs font-medium cursor-pointer">Save &amp; Publish Content</button>' +
                '</div>';
        }

        container.innerHTML = statsHtml + navHtml + bodyHtml;

        container.querySelectorAll('.admin-subtab-btn').forEach(function (btn) {
            btn.addEventListener('click', function () {
                adminSubTab = btn.getAttribute('data-admin-tab');
                renderAdminConsole();
            });
        });

        var searchEl = document.getElementById('adminCandSearch');
        if (searchEl) {
            searchEl.addEventListener('input', function (e) {
                adminSearchQuery = e.target.value;
                renderAdminConsole();
                var nextEl = document.getElementById('adminCandSearch');
                if (nextEl) { nextEl.focus(); nextEl.setSelectionRange(nextEl.value.length, nextEl.value.length); }
            });
        }

        var createBtn = document.getElementById('adminCreateCandBtn');
        if (createBtn) {
            createBtn.addEventListener('click', async function () {
                var payload = {
                    cid: document.getElementById('newCandCid').value.trim(),
                    password: document.getElementById('newCandPass').value.trim(),
                    fullName: document.getElementById('newCandName').value.trim(),
                    role: document.getElementById('newCandRole').value.trim(),
                    calibratedGpa: document.getElementById('newCandGpa').value,
                    grade: document.getElementById('newCandGrade').value.trim(),
                    productManager: document.getElementById('newCandPm').value.trim()
                };
                if (!payload.cid || !payload.password || !payload.fullName) {
                    return showToast('CID, Password aur Full Name zaroori hai.');
                }
                try {
                    await apiJson('/api/admin/candidates', { method: 'POST', headers: { 'x-admin-token': adminToken }, body: JSON.stringify(payload) });
                    showToast('Candidate created: ' + payload.cid);
                    await loadAndRenderAdmin();
                } catch (err) { showToast(err.message || 'Create failed'); }
            });
        }

        container.querySelectorAll('.admin-save-cand-btn').forEach(function (btn) {
            btn.addEventListener('click', async function () {
                var cid = btn.getAttribute('data-cid');
                var candObj = cands.find(function (x) { return x.cid === cid; }) || {};
                var skillsRaw = document.getElementById('adminSkills-' + cid).value;
                var skillsArr = skillsRaw.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
                var deadlineRaw = document.getElementById('adminDeadline-' + cid).value;
                var payload = {
                    newCid: document.getElementById('adminCid-' + cid).value.trim(),
                    password: document.getElementById('adminPass-' + cid).value.trim(),
                    fullName: document.getElementById('adminName-' + cid).value.trim(),
                    role: document.getElementById('adminRole-' + cid).value.trim(),
                    calibratedGpa: document.getElementById('adminGpa-' + cid).value,
                    grade: document.getElementById('adminGrade-' + cid).value.trim(),
                    email: document.getElementById('adminEmail-' + cid).value.trim(),
                    phone: document.getElementById('adminPhone-' + cid).value.trim(),
                    city: document.getElementById('adminCity-' + cid).value.trim(),
                    practicalGpa: document.getElementById('adminPracGpa-' + cid).value,
                    github: document.getElementById('adminGithub-' + cid).value.trim(),
                    linkedin: document.getElementById('adminLinkedin-' + cid).value.trim(),
                    portfolio: document.getElementById('adminPortfolio-' + cid).value.trim(),
                    bio: document.getElementById('adminBio-' + cid).value.trim(),
                    skills: skillsArr,
                    adminRemarks: document.getElementById('adminRemarks-' + cid).value.trim(),
                    profileStatus: document.getElementById('adminProfStatus-' + cid).value,
                    productManager: document.getElementById('adminPm-' + cid).value.trim(),
                    round2DeadlineAt: deadlineRaw ? new Date(deadlineRaw).toISOString() : null,
                    documents: Object.assign({}, candObj.documents || {}, { verificationStatus: document.getElementById('adminDocStatus-' + cid).value })
                };
                container.querySelectorAll('.admin-status-sel[data-cid="' + cid + '"]').forEach(function (sel) { payload[sel.getAttribute('data-field')] = sel.value; });
                try {
                    await apiJson('/api/admin/candidate/' + encodeURIComponent(cid), { method: 'PUT', headers: { 'x-admin-token': adminToken }, body: JSON.stringify(payload) });
                    showToast('Saved ' + payload.newCid);
                    await loadAndRenderAdmin();
                } catch (err) { showToast(err.message || 'Update failed'); }
            });
        });

        container.querySelectorAll('.admin-del-cand-btn').forEach(function (btn) {
            btn.addEventListener('click', async function () {
                var cid = btn.getAttribute('data-del-cid');
                if (!window.confirm('Delete candidate ' + cid + '? This also deletes their tickets and unbooks their slot.')) return;
                try {
                    await apiJson('/api/admin/candidate/' + encodeURIComponent(cid), { method: 'DELETE', headers: { 'x-admin-token': adminToken } });
                    showToast('Deleted ' + cid);
                    await loadAndRenderAdmin();
                } catch (err) { showToast(err.message || 'Delete failed'); }
            });
        });

        var addSlotBtn = document.getElementById('adminAddSlotBtn');
        if (addSlotBtn) {
            addSlotBtn.addEventListener('click', async function () {
                var slotDate = document.getElementById('newSlotDate').value;
                var slotLabel = document.getElementById('newSlotLabel').value.trim();
                var timeWindow = document.getElementById('newSlotTime').value.trim();
                var interviewer = document.getElementById('newSlotInterviewer').value.trim();
                var meetingLink = document.getElementById('newSlotMeet').value.trim();
                if (!slotDate || !slotLabel || !timeWindow) return showToast('Fill date, label, and time.');
                await apiJson('/api/admin/slots', { method: 'POST', headers: { 'x-admin-token': adminToken }, body: JSON.stringify({ slotDate: slotDate, slotLabel: slotLabel, timeWindow: timeWindow, interviewer: interviewer, meetingLink: meetingLink }) });
                showToast('Slot added.');
                await loadAndRenderAdmin();
            });
        }

        container.querySelectorAll('.admin-save-slot-btn').forEach(function (btn) {
            btn.addEventListener('click', async function () {
                var id = btn.getAttribute('data-save-slot');
                var payload = {
                    slotLabel: document.getElementById('slotLabel-' + id).value.trim(),
                    timeWindow: document.getElementById('slotTime-' + id).value.trim(),
                    interviewer: document.getElementById('slotInt-' + id).value.trim(),
                    meetingLink: document.getElementById('slotMeet-' + id).value.trim(),
                    bookedByCid: document.getElementById('slotAssign-' + id).value
                };
                try {
                    await apiJson('/api/admin/slots/' + id, { method: 'PUT', headers: { 'x-admin-token': adminToken }, body: JSON.stringify(payload) });
                    showToast('Slot updated.');
                    await loadAndRenderAdmin();
                } catch (err) { showToast(err.message || 'Slot update failed'); }
            });
        });

        container.querySelectorAll('.admin-del-slot-btn').forEach(function (btn) {
            btn.addEventListener('click', async function () {
                await apiJson('/api/admin/slots/' + btn.getAttribute('data-del-slot'), { method: 'DELETE', headers: { 'x-admin-token': adminToken } });
                showToast('Slot deleted.');
                await loadAndRenderAdmin();
            });
        });

        container.querySelectorAll('.admin-tfilter-btn').forEach(function (btn) {
            btn.addEventListener('click', function () { adminTicketFilter = btn.getAttribute('data-tfilter'); renderAdminConsole(); });
        });

        container.querySelectorAll('.admin-reply-btn').forEach(function (btn) {
            btn.addEventListener('click', async function () {
                var tid = btn.getAttribute('data-tid');
                await apiJson('/api/admin/tickets/' + tid, { method: 'PUT', headers: { 'x-admin-token': adminToken }, body: JSON.stringify({ status: document.getElementById('tStatus-' + tid).value, adminReply: document.getElementById('tReply-' + tid).value.trim() }) });
                showToast('Response sent.');
                await loadAndRenderAdmin();
            });
        });

        container.querySelectorAll('.admin-del-ticket-btn').forEach(function (btn) {
            btn.addEventListener('click', async function () {
                var tid = btn.getAttribute('data-del-ticket');
                await apiJson('/api/admin/tickets/' + tid, { method: 'DELETE', headers: { 'x-admin-token': adminToken } });
                showToast('Ticket deleted.');
                await loadAndRenderAdmin();
            });
        });

        var pmTargetEl = document.getElementById('pmAlertTarget');
        if (pmTargetEl) {
            pmTargetEl.addEventListener('change', function () {
                var selCid = pmTargetEl.value;
                var senderInput = document.getElementById('pmAlertSender');
                if (!senderInput) return;
                var candObj = cands.find(function (x) { return x.cid === selCid; });
                if (candObj && candObj.productManager) {
                    senderInput.value = candObj.productManager;
                } else {
                    senderInput.value = 'Product Manager';
                }
            });
        }

        var sendAlertBtn = document.getElementById('adminSendAlertBtn');
        if (sendAlertBtn) {
            sendAlertBtn.addEventListener('click', async function () {
                var targetCid = document.getElementById('pmAlertTarget').value;
                var pmName = document.getElementById('pmAlertSender').value.trim() || 'Product Manager';
                var title = document.getElementById('pmAlertTitle').value.trim();
                var message = document.getElementById('pmAlertMessage').value.trim();
                if (!title || !message) return showToast('Title aur Message zaroori hai.');
                try {
                    await apiJson('/api/admin/alerts', {
                        method: 'POST',
                        headers: { 'x-admin-token': adminToken },
                        body: JSON.stringify({ targetCid: targetCid || null, pmName: pmName, title: title, message: message })
                    });
                    showToast('Forced PM Alert sent!');
                    await loadAndRenderAdmin();
                } catch (err) { showToast(err.message || 'Failed to send alert'); }
            });
        }

        container.querySelectorAll('.admin-del-alert-btn').forEach(function (btn) {
            btn.addEventListener('click', async function () {
                var aid = btn.getAttribute('data-del-alert');
                await apiJson('/api/admin/alerts/' + aid, { method: 'DELETE', headers: { 'x-admin-token': adminToken } });
                showToast('Alert deleted.');
                await loadAndRenderAdmin();
            });
        });

        var saveCmsBtn = document.getElementById('adminSaveCmsBtn');
        if (saveCmsBtn) {
            saveCmsBtn.addEventListener('click', async function () {
                var payload = {
                    brandName: document.getElementById('cmsBrandName').value.trim(),
                    portalTitle: document.getElementById('cmsPortalTitle').value.trim(),
                    loginTitle: document.getElementById('cmsLoginTitle').value.trim(),
                    loginSubtitle: document.getElementById('cmsLoginSubtitle').value.trim(),
                    announcementBanner: document.getElementById('cmsBanner').value.trim(),
                    round2Instructions: document.getElementById('cmsRound2Instr').value.trim(),
                    supportNote: document.getElementById('cmsSupportNote').value.trim(),
                    footerNote: document.getElementById('cmsFooterNote').value.trim()
                };
                try {
                    var res = await apiJson('/api/admin/portal-settings', { method: 'PUT', headers: { 'x-admin-token': adminToken }, body: JSON.stringify(payload) });
                    if (res && res.settings) {
                        portalSettings = res.settings;
                        applyPortalSettings();
                    }
                    showToast('Portal content saved & synced!');
                    await loadAndRenderAdmin();
                } catch (err) { showToast(err.message || 'Save failed'); }
            });
        }
    }

    /* ---------------------------------------------------------
       10. GROUNDED ASSISTANT (ZERO ADMIN EXPOSURE)
       --------------------------------------------------------- */
    var STOPWORDS = { a:1, an:1, the:1, is:1, are:1, in:1, on:1, to:1, for:1, of:1, with:1, and:1, or:1, my:1, me:1, i:1, you:1, your:1, what:1, how:1, can:1 };
    function buildKnowledgeBase() {
        var chunks = [
            { id: 'g1', source: 'Hiring Pipeline', tags: 'round 1 round 2 round 3 offer', content: 'Round 1 cleared on 2 Dec 2026 with a 12-day window (until 14 Dec 2026) to complete Round 2.' },
            { id: 'g2', source: 'Interview Hub', tags: 'slot book schedule calendar system check', content: 'Self-book 1 open slot in the Interview Hub tab, download your .ics calendar invite, and run the Pre-Flight System Check.' },
            { id: 'g3', source: 'Role Terms', tags: '6 day week 3 week onboarding remote laptop hike 200%', content: '6-day work week, 3-week no-holiday initial onboarding, remote task-based work, and up to a 200% salary hike.' },
            { id: 'g4', source: 'Help Desk', tags: 'support query complaint hiring@vforever.in', content: 'Raise a Query or Complaint in Help Desk for our Hiring Team, or email hiring@vforever.in.' }
        ];
        if (!activeCandidate) return chunks;
        var c = activeCandidate;
        chunks.push({ id: 'c1', source: 'Evaluation Summary', tags: 'gpa grade practical score', content: c.fullName + ' (CID ' + c.cid + ') — Calibrated GPA: ' + c.calibratedGpa.toFixed(3) + '/10 (Grade ' + c.grade + '), Practical Task: ' + c.practicalGpa.toFixed(2) + '/10.' });
        return chunks;
    }
    function retrieveTopChunks(q) {
        var kb = buildKnowledgeBase();
        var tokens = q.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(function (t) { return t.length > 1 && !STOPWORDS[t]; });
        var scored = kb.map(function (ch) {
            var hay = (ch.source + ' ' + ch.tags + ' ' + ch.content).toLowerCase();
            var score = 0;
            tokens.forEach(function (t) { if (hay.indexOf(t) !== -1) score += 2; });
            return { ch: ch, score: score };
        }).sort(function (a, b) { return b.score - a.score; });
        return scored.slice(0, 3).map(function (x) { return x.ch; });
    }
    function updateRagHeader() {
        var el = document.getElementById('ragQuickPrompts');
        if (!el) return;
        el.innerHTML = ['What happens in Round 2?', 'What is my GPA?', 'Role terms?'].map(function (q) {
            return '<button type="button" class="rag-quick-btn shrink-0 px-2.5 py-1 rounded-md bg-canvas border border-line text-[11px] text-ink cursor-pointer">' + q + '</button>';
        }).join('');
        el.querySelectorAll('.rag-quick-btn').forEach(function (b) { b.addEventListener('click', function () { document.getElementById('ragInput').value = b.textContent; handleRagSend(); }); });
    }
    function renderRagMessages() {
        var box = document.getElementById('ragMessages');
        if (!box || !activeCandidate) return;
        var h = activeCandidate.chatHistory || [];
        box.innerHTML = h.length ? h.map(function (m) {
            return m.role === 'user'
                ? '<div class="flex justify-end"><div class="max-w-[85%] px-3 py-2 rounded-lg bg-ink text-white text-xs">' + escapeHtml(m.text) + '</div></div>'
                : '<div class="flex justify-start"><div class="max-w-[90%] px-3 py-2 rounded-lg bg-white border border-line text-xs text-muted leading-relaxed">' + escapeHtml(m.text).replace(/\n/g, '<br/>') + '</div></div>';
        }).join('') : '<div class="p-4 rounded-lg bg-white border border-line text-xs text-muted">Ask anything about your evaluation, interview schedule, or role terms.</div>';
        box.scrollTop = box.scrollHeight;
    }
    function openRagDrawer() { document.getElementById('assistantBackdrop').classList.add('open'); document.getElementById('assistantDrawer').classList.add('open'); renderRagMessages(); }
    function closeRagDrawer() { document.getElementById('assistantBackdrop').classList.remove('open'); document.getElementById('assistantDrawer').classList.remove('open'); }
    function handleRagSend() {
        if (!activeCandidate || isRagGenerating) return;
        var inp = document.getElementById('ragInput');
        var q = (inp.value || '').trim();
        if (!q) return;
        inp.value = '';
        activeCandidate.chatHistory.push({ role: 'user', text: q });
        var reply = retrieveTopChunks(q).map(function (c) { return c.source + ': ' + c.content; }).join('\n\n');
        activeCandidate.chatHistory.push({ role: 'bot', text: reply });
        saveCandidateRecord();
        renderRagMessages();
    }

    /* ---------------------------------------------------------
       11. BOOTSTRAP
       --------------------------------------------------------- */
    async function bootApp() {
        togglePasswordBtn.addEventListener('click', function () {
            var isH = passwordInput.type === 'password';
            passwordInput.type = isH ? 'text' : 'password';
            togglePasswordBtn.textContent = isH ? 'Hide' : 'Show';
        });
        cidInput.addEventListener('input', clearLoginError);
        passwordInput.addEventListener('input', clearLoginError);
        signInBtn.addEventListener('click', handleLogin);
        cidInput.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); handleLogin(); } });
        passwordInput.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); handleLogin(); } });

        var hOut = document.getElementById('headerSignOutBtn');
        if (hOut) hOut.addEventListener('click', signOutAll);
        var mOut = document.getElementById('mobileSignOutBtn');
        if (mOut) mOut.addEventListener('click', signOutAll);
        document.getElementById('headerAlertsBtn').addEventListener('click', openAlertModal);
        document.getElementById('alertModalCloseBtn').addEventListener('click', closeAlertModal);
        document.getElementById('profileReviewCloseBtn').addEventListener('click', closeProfileReviewModal);

        document.getElementById('cmdPaletteBtn').addEventListener('click', openCmdPalette);
        document.getElementById('cmdCloseBtn').addEventListener('click', closeCmdPalette);
        document.getElementById('cmdSearchInput').addEventListener('input', function (e) { renderCmdResults(e.target.value); });
        document.addEventListener('keydown', function (e) {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openCmdPalette(); }
            if (e.key === 'Escape') { closeCmdPalette(); closeAlertModal(); closeRagDrawer(); }
        });

        document.getElementById('adminSignOutBtn').addEventListener('click', signOutAll);
        document.getElementById('adminRefreshBtn').addEventListener('click', async function () { await loadAndRenderAdmin(); showToast('Synced.'); });

        document.querySelectorAll('.nav-tab').forEach(function (btn) {
            btn.addEventListener('click', function () { switchTab(btn.getAttribute('data-tab')); });
        });

        document.getElementById('assistantFab').addEventListener('click', openRagDrawer);
        document.getElementById('assistantBackdrop').addEventListener('click', closeRagDrawer);
        document.getElementById('ragCloseBtn').addEventListener('click', closeRagDrawer);
        document.getElementById('ragClearBtn').addEventListener('click', function () { if (!activeCandidate) return; activeCandidate.chatHistory = []; saveCandidateRecord(); renderRagMessages(); });
        document.getElementById('ragSendBtn').addEventListener('click', handleRagSend);
        document.getElementById('ragInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); handleRagSend(); } });

        var pmSubmitBtn = document.getElementById('pmForcedSubmitBtn');
        if (pmSubmitBtn) {
            pmSubmitBtn.addEventListener('click', async function () {
                if (!pendingPmAlerts.length || !activeCID) return;
                var ansEl = document.getElementById('pmForcedAnswer');
                var answer = ansEl ? ansEl.value.trim() : '';
                if (!answer) {
                    showToast('Please enter your response to continue.');
                    if (ansEl) ansEl.focus();
                    return;
                }
                var currentAlert = pendingPmAlerts[0];
                pmSubmitBtn.disabled = true;
                try {
                    await apiJson('/api/alerts/' + currentAlert.id + '/respond', {
                        method: 'POST',
                        body: JSON.stringify({ cid: activeCID, answer: answer })
                    });
                    pendingPmAlerts.shift();
                    showToast('Response sent to your Product Manager.');
                    showNextForcedPmAlert();
                } catch (err) {
                    showToast(err.message || 'Failed to submit response.');
                } finally {
                    pmSubmitBtn.disabled = false;
                }
            });
        }

        await loadPortalSettings();

        var restored = false;
        try {
            var raw = localStorage.getItem(SESSION_KEY);
            if (raw) {
                var parsed = JSON.parse(raw);
                if (parsed && parsed.role === 'admin' && parsed.token) { await enterAdminPortal(parsed.token); restored = true; }
                else if (parsed && parsed.role === 'candidate' && parsed.cid) {
                    var res = await apiJson('/api/candidate/' + encodeURIComponent(parsed.cid));
                    if (res && res.candidate) { await enterCandidatePortal(res.candidate, false); restored = true; }
                }
            }
        } catch (e) {}
        if (!restored) {
            loginScreen.style.display = 'flex';
            appShell.style.display = 'none';
            adminShell.style.display = 'none';
        }
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootApp);
    else bootApp();
})();
