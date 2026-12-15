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
    var activeInterview = null;
    var candidateTickets = [];
    var empSchedDate = '2026-12-14';
    var empSchedTime = '11:00 AM';
    var adminSchedDate = '2026-12-14';
    var adminSchedTime = '11:00 AM';
    var adminSchedCid = '';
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
            var [candRes, ivRes, ticketsRes] = await Promise.all([
                apiJson('/api/candidate/' + encodeURIComponent(activeCID)),
                apiJson('/api/interview/' + encodeURIComponent(activeCID)),
                apiJson('/api/tickets?cid=' + encodeURIComponent(activeCID))
            ]);
            if (candRes && candRes.candidate) activeCandidate = candRes.candidate;
            if (ivRes) activeInterview = ivRes.interview || null;
            if (ticketsRes && Array.isArray(ticketsRes.tickets)) candidateTickets = ticketsRes.tickets;
            updateAlertBadge();
        } catch (e) {}
    }

    /* ---------------------------------------------------------
       3. UTILITIES & TIMERS
       --------------------------------------------------------- */
    var _audioCtx = null;
    function playUiSound(type) {
        try {
            var Ctx = window.AudioContext || window.webkitAudioContext;
            if (!Ctx) return;
            if (!_audioCtx) _audioCtx = new Ctx();
            if (_audioCtx.state === 'suspended') _audioCtx.resume();
            var now = _audioCtx.currentTime;
            var playTone = function (freq, start, dur, vol, wave) {
                var osc = _audioCtx.createOscillator();
                var gain = _audioCtx.createGain();
                osc.type = wave || 'sine';
                osc.frequency.setValueAtTime(freq, now + start);
                gain.gain.setValueAtTime(0.001, now + start);
                gain.gain.exponentialRampToValueAtTime(vol || 0.08, now + start + 0.015);
                gain.gain.exponentialRampToValueAtTime(0.001, now + start + dur);
                osc.connect(gain);
                gain.connect(_audioCtx.destination);
                osc.start(now + start);
                osc.stop(now + start + dur + 0.02);
            };
            if (type === 'send') {
                playTone(587.33, 0, 0.11, 0.07, 'sine');
                playTone(880, 0.07, 0.16, 0.08, 'sine');
            } else if (type === 'book') {
                playTone(523.25, 0, 0.12, 0.07, 'triangle');
                playTone(659.25, 0.08, 0.12, 0.07, 'triangle');
                playTone(783.99, 0.16, 0.22, 0.08, 'triangle');
            } else if (type === 'error') {
                playTone(220, 0, 0.14, 0.06, 'sawtooth');
                playTone(185, 0.1, 0.18, 0.05, 'sawtooth');
            } else {
                playTone(660, 0, 0.09, 0.06, 'sine');
            }
        } catch (e) {}
    }

    function normalizeExternalUrl(url) {
        var u = String(url || '').trim();
        if (!u) return '';
        if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
        return u;
    }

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

    function isScheduleActiveOrDone(c, iv) {
        if (iv && iv.status && iv.status !== 'cancelled' && iv.status !== 'reschedule_requested') return true;
        var r2 = String((c && c.round2Status) || '').toLowerCase();
        return r2 === 'scheduled' || r2 === 'cleared' || r2 === 'under review';
    }

    function canEmployeeSchedule(c, iv) {
        if (iv && (iv.status === 'cancelled' || iv.status === 'reschedule_requested')) return true;
        if (iv && (iv.status === 'confirmed' || iv.status === 'rescheduled' || iv.status === 'under_review')) return false;
        var r2 = String((c && c.round2Status) || '').toLowerCase();
        return r2 !== 'scheduled' && r2 !== 'cleared' && r2 !== 'under review';
    }

    function updateAlertBadge() {
        var badge = document.getElementById('headerAlertCount');
        if (!badge || !activeCandidate) return;
        var comp = getProfileCompleteness(activeCandidate);
        var count = 0;
        if (!isScheduleActiveOrDone(activeCandidate, activeInterview)) count++;
        if (!comp.isComplete || activeCandidate.profileStatus === 'changes_requested') count++;
        if (activeCandidate.adminRemarks) count++;
        if (candidateTickets.some(function (t) { return Boolean(t.adminReply) || (t.messages && t.messages.some(function (m) { return m.senderRole === 'admin'; })); })) count++;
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
        { title: 'Go to Overview', hint: 'Dashboard & pipeline', run: function () { switchTab('journey'); } },
        { title: 'Open Interview Schedule', hint: 'Pick date & time on calendar', run: function () { switchTab('round2'); } },
        { title: 'Open Profile & Vault', hint: 'Resume, College ID & Portfolio', run: function () { switchTab('profile'); } },
        { title: 'Open Help Desk', hint: 'Raise Query or Complaint', run: function () { switchTab('support'); } },
        { title: 'View Action Reminders', hint: 'Profile & deadline alerts', run: function () { openAlertModal(); } },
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
        var iv = activeInterview && activeInterview.status !== 'cancelled' ? activeInterview : null;
        var hasSched = isScheduleActiveOrDone(c, iv);
        var meetHref = iv ? normalizeExternalUrl(iv.meetingLink) : '';
        var repliedTickets = candidateTickets.filter(function (t) {
            return Boolean(t.adminReply) || (t.messages && t.messages.some(function (m) { return m.senderRole === 'admin'; }));
        });

        var schedCardBody = '';
        if (iv) {
            var isConf = iv.status === 'confirmed' || iv.status === 'rescheduled';
            schedCardBody =
                '<p class="text-xs text-muted leading-relaxed">' +
                    (isConf
                        ? 'Your Round 2 interview is <strong class="text-emerald-600 font-semibold">Confirmed</strong> for <strong class="text-ink">' + escapeHtml(formatNiceDate(iv.scheduledDate)) + '</strong> at <strong class="text-ink">' + escapeHtml(iv.scheduledTime) + ' IST</strong>.'
                        : 'Your preferred slot (<strong class="text-ink">' + escapeHtml(formatNiceDate(iv.scheduledDate)) + ' · ' + escapeHtml(iv.scheduledTime) + '</strong>) is <strong class="text-amber-600 font-semibold">Under Admin Review</strong>.') +
                '</p>' +
                (isConf && meetHref
                    ? '<button type="button" id="alertJoinMeetBtn" data-meet-url="' + escapeHtml(meetHref) + '" class="w-full py-2.5 px-3 rounded-lg brand-grad text-xs font-semibold cursor-pointer">Join Google Meet &rarr;</button>'
                    : '<button type="button" id="alertGoRound2Btn" class="w-full py-2 px-3 rounded-lg bg-surface hover:bg-neutral-100 border border-line text-xs font-medium text-ink cursor-pointer">View Schedule</button>');
        } else if (hasSched) {
            schedCardBody = '<p class="text-xs text-emerald-600 font-medium">Round 2 status: ' + escapeHtml(c.round2Status) + '.</p>';
        } else {
            schedCardBody =
                '<p class="text-xs text-muted leading-relaxed">Round 1 status: <strong class="text-ink">' + escapeHtml(c.round1Status) + '</strong>. Pick your preferred date &amp; time on the calendar.</p>' +
                '<div class="flex items-center justify-between bg-surface border border-line rounded-lg px-3 py-2">' +
                    '<span class="text-[11px] text-muted">Schedule Deadline</span>' +
                    '<span class="live-countdown-timer text-xs font-semibold tabular-nums text-ink">' + escapeHtml(parts.formatted) + '</span>' +
                '</div>' +
                '<button type="button" id="alertGoRound2Btn" class="w-full py-2.5 px-3 rounded-lg brand-grad text-xs font-semibold cursor-pointer">Pick Date &amp; Time &rarr;</button>';
        }

        var html =
            '<div class="p-4 rounded-xl border border-line bg-canvas space-y-3">' +
                '<div class="flex items-center justify-between gap-2">' +
                    '<span class="text-xs font-semibold text-ink">Round 2 Interview</span>' +
                    '<span class="text-[10px] font-semibold px-2.5 py-0.5 rounded-full border ' + getStatusBadgeClass(c.round2Status) + '">' + escapeHtml(c.round2Status) + '</span>' +
                '</div>' +
                schedCardBody +
            '</div>' +

            (c.adminRemarks
                ? '<div class="p-4 rounded-xl border border-l-[3px] border-line border-l-[var(--brand)] bg-canvas space-y-1">' +
                      '<div class="text-[11px] font-semibold uppercase tracking-wider text-muted">Hiring Team Note</div>' +
                      '<p class="text-xs text-ink leading-relaxed">' + escapeHtml(c.adminRemarks) + '</p>' +
                  '</div>'
                : '') +

            '<div class="p-4 rounded-xl border border-line bg-canvas space-y-2.5">' +
                '<div class="flex items-center justify-between gap-2">' +
                    '<span class="text-xs font-semibold text-ink">Profile &amp; Document Vault</span>' +
                    '<span class="text-xs font-bold tabular-nums text-ink">' + comp.pct + '%</span>' +
                '</div>' +
                '<div class="w-full h-1.5 rounded-full bg-surface overflow-hidden"><div class="h-full rounded-full bg-ink" style="width:' + comp.pct + '%"></div></div>' +
                (comp.isComplete
                    ? '<p class="text-xs text-emerald-600 font-medium">Profile &amp; documents complete (' + escapeHtml((c.profileStatus || 'incomplete').replace('_', ' ')) + ').</p>'
                    : '<p class="text-xs text-muted leading-relaxed">Missing: <strong class="text-ink">' + escapeHtml(comp.missing.join(', ')) + '</strong>.</p>' +
                      '<button type="button" id="alertGoProfileBtn" class="w-full py-2 px-3 rounded-lg bg-surface hover:bg-neutral-100 border border-line text-xs font-medium text-ink cursor-pointer">Complete Profile &amp; Vault</button>') +
            '</div>';

        if (c.offerStatus && c.offerStatus.toLowerCase() === 'offered') {
            html +=
                '<div class="p-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 space-y-1">' +
                    '<div class="text-xs font-semibold text-emerald-600">Offer Status: Offered</div>' +
                    '<p class="text-xs text-ink">Congratulations! Check your Overview &amp; Help Desk for onboarding steps.</p>' +
                '</div>';
        }

        if (repliedTickets.length > 0) {
            html +=
                '<div class="p-4 rounded-xl border border-line bg-canvas space-y-2">' +
                    '<div class="text-xs font-semibold text-ink">Help Desk Updates (' + repliedTickets.length + ')</div>' +
                    '<p class="text-xs text-muted">Latest reply on: <strong class="text-ink">' + escapeHtml(repliedTickets[0].subject) + '</strong></p>' +
                    '<button type="button" id="alertGoSupportBtn" class="w-full py-2 px-3 rounded-lg brand-grad text-xs font-semibold cursor-pointer">Open Help Desk &rarr;</button>' +
                '</div>';
        }

        body.innerHTML = html;
        modal.style.display = 'flex';

        var jMeetBtn = document.getElementById('alertJoinMeetBtn');
        if (jMeetBtn) jMeetBtn.addEventListener('click', function () { playUiSound('book'); window.open(jMeetBtn.getAttribute('data-meet-url'), '_blank', 'noopener,noreferrer'); });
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
        activeTab = (tabName === 'growth' || tabName === 'report') ? 'journey' : tabName;
        var titles = { journey: 'Overview', round2: 'Schedule', profile: 'Profile & Vault', support: 'Help Desk' };
        var titleEl = document.getElementById('desktopPageTitle');
        if (titleEl) titleEl.textContent = titles[activeTab] || 'Workspace';
        document.querySelectorAll('.nav-tab').forEach(function (btn) {
            btn.classList.toggle('active', btn.getAttribute('data-tab') === activeTab);
        });
        window.scrollTo({ top: 0, behavior: 'instant' });
        renderActiveTab();
    }

    function renderActiveTab() {
        var container = document.getElementById('tabContent');
        if (!container || !activeCandidate) return;
        if (activeTab === 'journey') renderHome(container);
        else if (activeTab === 'round2') renderInterviewHub(container);
        else if (activeTab === 'profile') renderVaultProfile(container);
        else if (activeTab === 'support') renderHelpDesk(container);
        else renderHome(container);
    }

    /* ---------------------------------------------------------
       TAB 1: HOME (BENTO + SEGMENTED PIPELINE + ACTIVITY FEED)
       --------------------------------------------------------- */
    function renderHome(container) {
        var c = activeCandidate;
        var liveReadiness = computeLiveReadinessPct(c);
        var comp = getProfileCompleteness(c);
        var parts = getDeadlineParts(c.round2DeadlineAt);
        var booked = activeInterview && activeInterview.status !== 'cancelled' ? activeInterview : null;
        var repliedTickets = candidateTickets.filter(function (t) { return Boolean(t.adminReply) || (t.messages && t.messages.length > 0); });

        var gpaPct = Math.max(0, Math.min(100, (Number(c.calibratedGpa || 0) / 10) * 100));
        var ringRadius = 30;
        var ringCirc = 2 * Math.PI * ringRadius;
        var ringOffset = ringCirc * (1 - gpaPct / 100);

        var stages = [
            { num: '01', name: 'Round 1: Technical', status: c.round1Status, done: c.round1Status === 'Cleared' },
            { num: '02', name: 'Round 2: Live Coding', status: c.round2Status, done: c.round2Status === 'Cleared' || c.round2Status === 'Scheduled' },
            { num: '03', name: 'Round 3: Founder', status: c.round3Status, done: c.round3Status === 'Cleared' },
            { num: '04', name: 'Final Offer', status: c.offerStatus, done: c.offerStatus === 'Offered' }
        ];

        var pipelineHtml = stages.map(function (st) {
            return (
                '<div class="relative p-4 rounded-2xl border transition-all ' + (st.done ? 'border-emerald-500/30 bg-emerald-500/[0.04]' : 'border-line bg-surface') + '">' +
                    '<div class="flex items-center justify-between gap-2">' +
                        '<div class="flex items-center gap-2">' +
                            '<span class="w-6 h-6 rounded-full text-[10px] font-bold flex items-center justify-center ' + (st.done ? 'bg-emerald-500 text-white' : 'bg-canvas border border-line text-muted') + '">' + (st.done ? '&#10003;' : st.num) + '</span>' +
                            '<span class="text-xs font-semibold text-ink">' + st.name + '</span>' +
                        '</div>' +
                    '</div>' +
                    '<div class="mt-3 flex items-center justify-between gap-2">' +
                        '<span class="text-[10px] font-semibold px-2.5 py-0.5 rounded-full border ' + getStatusBadgeClass(st.status) + '">' + escapeHtml(st.status) + '</span>' +
                        '<div class="w-16 h-1.5 rounded-full bg-canvas overflow-hidden"><div class="h-full rounded-full ' + (st.done ? 'bg-emerald-500 w-full' : 'bg-ink/40 w-1/3') + '"></div></div>' +
                    '</div>' +
                '</div>'
            );
        }).join('');

        var hasSched = isScheduleActiveOrDone(c, booked);
        var activityItems = [
            { title: 'Round 1: ' + c.round1Status, time: 'Stage 01', desc: 'Score ' + c.calibratedGpa.toFixed(3) + '/10 (Grade ' + c.grade + ')' },
            booked
                ? { title: booked.status === 'confirmed' || booked.status === 'rescheduled' ? 'Round 2 Confirmed' : 'Round 2 Under Review', time: booked.scheduledDate, desc: booked.scheduledTime + ' · ' + (booked.interviewer || 'Vforever Tech Panel') }
                : { title: 'Round 2 Schedule Pending', time: 'Action Needed', desc: 'Pick your date & time in the Schedule tab' },
            repliedTickets.length
                ? { title: 'Hiring Team Replied', time: 'Support', desc: repliedTickets[0].subject + (repliedTickets[0].adminReply ? ': ' + repliedTickets[0].adminReply : '') }
                : { title: 'Profile & Vault Status', time: comp.pct + '%', desc: comp.isComplete ? 'All profile & document links verified' : 'Missing: ' + comp.missing.slice(0, 2).join(', ') }
        ];

        container.innerHTML =
            '<div class="space-y-5 anim-enter">' +
                '<!-- Executive Hero Card -->' +
                '<div class="e-card hero-mesh p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">' +
                    '<div class="flex items-start sm:items-center gap-4">' +
                        '<div class="w-14 h-14 rounded-xl bg-ink text-white flex items-center justify-center text-lg font-bold shadow-sm shrink-0">' + escapeHtml(getInitials(c.fullName)) + '</div>' +
                        '<div class="space-y-1.5 min-w-0">' +
                            '<div class="flex flex-wrap items-center gap-2">' +
                                '<span class="px-2.5 py-0.5 rounded bg-canvas text-ink border border-line text-[10px] font-semibold tracking-wide">CID ' + escapeHtml(c.cid) + '</span>' +
                                '<span class="px-2.5 py-0.5 rounded bg-canvas border border-line text-[10px] font-medium text-muted">' + escapeHtml(c.role) + '</span>' +
                            '</div>' +
                            '<h1 class="text-xl sm:text-2xl font-bold tracking-[-0.02em] text-ink truncate">Welcome, ' + escapeHtml(c.fullName) + '</h1>' +
                            '<div class="text-xs text-muted">Reporting Product Manager: <strong class="text-ink font-semibold">' + escapeHtml(c.productManager || 'Pending Assignment') + '</strong></div>' +
                        '</div>' +
                    '</div>' +

                    '<div class="flex flex-wrap items-center gap-3">' +
                        '<div class="flex items-center gap-3 px-4 py-2.5 rounded-xl bg-canvas border border-line">' +
                            '<svg class="w-14 h-14 shrink-0" viewBox="0 0 72 72">' +
                                '<circle cx="36" cy="36" r="' + ringRadius + '" fill="none" stroke="var(--border-line)" stroke-width="6"></circle>' +
                                '<circle cx="36" cy="36" r="' + ringRadius + '" fill="none" stroke="var(--brand)" stroke-width="6" stroke-linecap="round" stroke-dasharray="' + ringCirc.toFixed(2) + '" stroke-dashoffset="' + ringOffset.toFixed(2) + '" class="gpa-ring-circle"></circle>' +
                                '<text x="36" y="40" text-anchor="middle" fill="var(--text-ink)" font-size="13" font-weight="700">' + c.calibratedGpa.toFixed(1) + '</text>' +
                            '</svg>' +
                            '<div>' +
                                '<div class="text-[10px] uppercase tracking-wider text-muted font-semibold">Calibrated Score</div>' +
                                '<div class="text-sm font-bold text-ink tabular-nums">' + c.calibratedGpa.toFixed(3) + ' / 10</div>' +
                                '<div class="text-[11px] text-emerald-600 font-medium">Grade ' + escapeHtml(c.grade) + '</div>' +
                            '</div>' +
                        '</div>' +
                        '<div class="flex flex-col gap-2">' +
                            (!hasSched
                                ? '<div class="px-3.5 py-1.5 rounded-lg bg-canvas border border-line flex items-center justify-between gap-3"><span class="text-[10px] text-muted">Window</span><span class="live-countdown-timer text-xs font-semibold tabular-nums text-ink">' + escapeHtml(parts.formatted) + '</span></div>'
                                : '<div class="px-3.5 py-1.5 rounded-lg bg-canvas border border-line flex items-center justify-between gap-3"><span class="text-[10px] text-muted">Schedule</span><span class="text-xs font-semibold text-emerald-600 capitalize">' + escapeHtml(booked ? booked.status.replace('_', ' ') : c.round2Status) + '</span></div>') +
                            (canEmployeeSchedule(c, booked) ? '<button type="button" id="homeBookBtn" class="px-4 py-2 rounded-lg brand-grad text-xs font-semibold shadow-sm cursor-pointer">Schedule Interview &rarr;</button>' : '') +
                        '</div>' +
                    '</div>' +
                '</div>' +

                (c.profileStatus === 'under_review'
                    ? '<div class="e-card p-4 border-amber-500/30 bg-amber-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2">' +
                          '<div><div class="text-xs font-semibold text-amber-600">Profile Under Review</div><p class="text-xs text-muted mt-0.5">Your updated profile has been submitted for verification. Only Overview is accessible until the Hiring Team approves your profile.</p></div>' +
                          '<span class="text-[11px] font-semibold px-3 py-1 rounded-full bg-surface border border-amber-500/30 text-amber-600 shrink-0">Under Review</span>' +
                      '</div>'
                    : c.profileStatus === 'changes_requested'
                    ? '<div class="e-card p-4 border-red-500/30 bg-red-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2">' +
                          '<div><div class="text-xs font-semibold text-red-600">Profile Update Requested</div><p class="text-xs text-muted mt-0.5">Please review the Hiring Team note and update your details in Profile &amp; Vault.</p></div>' +
                          '<button type="button" data-jump="profile" class="home-jump px-3.5 py-1.5 rounded-lg bg-ink text-white text-xs font-medium shrink-0 cursor-pointer">Update Profile</button>' +
                      '</div>'
                    : '') +

                (c.adminRemarks ? '<div class="e-card p-4 border-l-[3px] border-l-[var(--brand)] text-xs text-ink"><strong class="font-semibold">Hiring Team Note:</strong> ' + escapeHtml(c.adminRemarks) + '</div>' : '') +

                '<!-- 4-Stage Pipeline -->' +
                '<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">' + pipelineHtml + '</div>' +

                '<!-- KPI Bento Row -->' +
                '<div class="grid grid-cols-1 md:grid-cols-3 gap-4">' +
                    '<div class="e-card e-card-interactive p-5 flex flex-col justify-between space-y-4">' +
                        '<div class="flex items-center justify-between">' +
                            '<span class="text-xs font-semibold text-muted">Interview Schedule</span>' +
                            '<button type="button" data-jump="round2" class="home-jump text-[11px] font-semibold text-ink hover:underline cursor-pointer">Open &rarr;</button>' +
                        '</div>' +
                        '<div>' +
                            '<div class="text-lg font-bold text-ink">' + (booked ? escapeHtml(formatNiceDate(booked.scheduledDate)) : 'Not Scheduled') + '</div>' +
                            '<div class="text-xs text-muted mt-1">' + (booked ? escapeHtml(booked.scheduledTime) + ' IST · ' + escapeHtml(booked.status.replace('_', ' ')) : 'Pick your date & time on calendar') + '</div>' +
                        '</div>' +
                    '</div>' +

                    '<div class="e-card e-card-interactive p-5 flex flex-col justify-between space-y-4">' +
                        '<div class="flex items-center justify-between">' +
                            '<span class="text-xs font-semibold text-muted">Readiness &amp; Vault</span>' +
                            '<button type="button" data-jump="profile" class="home-jump text-[11px] font-semibold text-ink hover:underline cursor-pointer">Manage &rarr;</button>' +
                        '</div>' +
                        '<div class="space-y-2">' +
                            '<div class="flex items-baseline justify-between"><span class="text-3xl font-bold tracking-tight tabular-nums text-ink">' + liveReadiness + '%</span><span class="text-[11px] text-muted">Profile ' + comp.pct + '%</span></div>' +
                            '<div class="w-full h-1.5 rounded-full bg-canvas overflow-hidden"><div class="h-full rounded-full bg-ink transition-all duration-500" style="width:' + comp.pct + '%"></div></div>' +
                        '</div>' +
                    '</div>' +

                    '<div class="e-card e-card-interactive p-5 space-y-3">' +
                        '<div class="flex items-center justify-between">' +
                            '<span class="text-xs font-semibold text-muted">Recent Updates</span>' +
                            '<button type="button" data-jump="support" class="home-jump text-[11px] font-semibold text-ink hover:underline cursor-pointer">Help Desk &rarr;</button>' +
                        '</div>' +
                        '<div class="space-y-3">' +
                            activityItems.map(function (a) {
                                return '<div class="flex items-start justify-between gap-2 text-xs border-b border-line pb-2 last:border-b-0 last:pb-0"><div class="min-w-0 flex-1"><div class="font-semibold text-ink truncate">' + escapeHtml(a.title) + '</div><p class="text-[11px] text-muted truncate">' + escapeHtml(a.desc) + '</p></div><span class="text-[10px] text-muted shrink-0">' + escapeHtml(a.time) + '</span></div>';
                            }).join('') +
                        '</div>' +
                    '</div>' +
                '</div>' +

                '<!-- Bottom Split: Focus Priorities + Role Terms -->' +
                '<div class="grid grid-cols-1 lg:grid-cols-12 gap-4">' +
                    '<div class="lg:col-span-7 e-card p-5">' +
                        '<div class="flex items-center justify-between mb-3">' +
                            '<h2 class="text-sm font-semibold text-ink">Top Focus Priorities</h2>' +
                            '<button type="button" data-jump="round2" class="home-jump text-[11px] font-semibold text-ink hover:underline cursor-pointer">Schedule &rarr;</button>' +
                        '</div>' +
                        '<div class="divide-y divide-line">' +
                            c.topPriorities.map(function (p, i) {
                                return '<div class="py-3 first:pt-0 last:pb-0 flex gap-3"><span class="w-6 h-6 rounded-md bg-canvas border border-line text-ink text-[11px] font-bold flex items-center justify-center shrink-0 tabular-nums">0' + (i + 1) + '</span><div><div class="text-xs font-semibold text-ink">' + escapeHtml(p.title) + '</div><p class="text-xs text-muted mt-0.5 leading-relaxed">' + escapeHtml(p.detail) + '</p></div></div>';
                            }).join('') +
                        '</div>' +
                    '</div>' +

                    '<div class="lg:col-span-5 e-card p-5 space-y-3">' +
                        '<h2 class="text-sm font-semibold text-ink">Role Terms &amp; Growth</h2>' +
                        '<div class="grid grid-cols-2 gap-2.5 text-xs">' +
                            '<div class="p-3 rounded-xl bg-canvas border border-line"><div class="text-[10px] text-muted">Work Week</div><div class="font-semibold text-ink mt-0.5">6-Day Schedule</div></div>' +
                            '<div class="p-3 rounded-xl bg-canvas border border-line"><div class="text-[10px] text-muted">Onboarding</div><div class="font-semibold text-ink mt-0.5">3-Week No-Holiday</div></div>' +
                            '<div class="p-3 rounded-xl bg-canvas border border-line"><div class="text-[10px] text-muted">Mode</div><div class="font-semibold text-ink mt-0.5">Remote Task-Based</div></div>' +
                            '<div class="p-3 rounded-xl bg-canvas border border-line"><div class="text-[10px] text-muted">Growth</div><div class="font-semibold text-emerald-600 mt-0.5">Up to 200% Hike</div></div>' +
                        '</div>' +
                        '<p class="text-xs text-muted leading-relaxed">Projects: MERN stack, full-stack apps, ERP solutions, and AI agents. Requires personal laptop &amp; stable Wi-Fi.</p>' +
                    '</div>' +
                '</div>' +
            '</div>';

        var homeBook = document.getElementById('homeBookBtn');
        if (homeBook) homeBook.addEventListener('click', function () { switchTab('round2'); });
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
    var calViewState = {
        emp: { year: 2026, month: 11 },
        admin: { year: 2026, month: 11 }
    };

    function parseClockTime(str) {
        var m = String(str || '11:00 AM').match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
        if (!m) return { hour: 11, minute: 0, ampm: 'AM' };
        var h = Math.max(1, Math.min(12, Number(m[1])));
        var min = Math.max(0, Math.min(59, Number(m[2])));
        var ap = m[3].toUpperCase();
        return { hour: h, minute: min, ampm: ap };
    }

    function formatClockTime(hour12, minute, ampm) {
        return pad2(hour12) + ':' + pad2(minute) + ' ' + ampm;
    }

    function formatNiceDate(yyyyMmDd) {
        if (!yyyyMmDd) return '';
        var parts = yyyyMmDd.split('-');
        if (parts.length !== 3) return yyyyMmDd;
        var dt = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
        return dt.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
    }

    function renderModernSchedulerWidget(prefix, selectedDate, selectedTime) {
        var vst = calViewState[prefix] || { year: 2026, month: 11 };
        var monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
        var firstDay = new Date(vst.year, vst.month, 1).getDay();
        var daysInMonth = new Date(vst.year, vst.month + 1, 0).getDate();

        var dayCells = '';
        for (var b = 0; b < firstDay; b++) {
            dayCells += '<div></div>';
        }
        for (var d = 1; d <= daysInMonth; d++) {
            var iso = vst.year + '-' + pad2(vst.month + 1) + '-' + pad2(d);
            var isSel = iso === selectedDate;
            dayCells += '<button type="button" data-cal-prefix="' + prefix + '" data-cal-date="' + iso + '" class="cal-day-btn h-9 w-full rounded-xl text-xs font-medium transition-colors cursor-pointer ' + (isSel ? 'bg-ink text-white font-semibold shadow-sm' : 'hover:bg-canvas text-ink') + '">' + d + '</button>';
        }

        var t = parseClockTime(selectedTime);
        var handAngle = (t.hour % 12) * 30;
        var dialButtons = '';
        for (var h = 1; h <= 12; h++) {
            var angleRad = ((h * 30) - 90) * (Math.PI / 180);
            var rx = 50 + 38 * Math.cos(angleRad);
            var ry = 50 + 38 * Math.sin(angleRad);
            var activeH = h === t.hour;
            dialButtons += '<button type="button" data-clk-prefix="' + prefix + '" data-clk-hour="' + h + '" style="left:' + rx.toFixed(1) + '%;top:' + ry.toFixed(1) + '%;transform:translate(-50%,-50%);" class="clk-hour-btn absolute w-7 h-7 rounded-full text-[11px] font-semibold flex items-center justify-center cursor-pointer transition-colors ' + (activeH ? 'bg-ink text-white shadow' : 'text-ink hover:bg-neutral-100') + '">' + h + '</button>';
        }

        var mins = [0, 15, 30, 45];
        var presets = ['10:00 AM', '11:30 AM', '02:00 PM', '04:00 PM', '06:00 PM'];

        return (
            '<div class="grid grid-cols-1 md:grid-cols-2 gap-4">' +
                '<div class="p-4 rounded-2xl border border-line bg-surface space-y-3">' +
                    '<div class="flex items-center justify-between">' +
                        '<span class="text-xs font-semibold text-ink">' + monthNames[vst.month] + ' ' + vst.year + '</span>' +
                        '<div class="flex items-center gap-1">' +
                            '<button type="button" data-cal-nav="-1" data-cal-prefix="' + prefix + '" class="cal-nav-btn w-7 h-7 rounded-lg border border-line bg-canvas hover:bg-neutral-100 text-xs text-ink cursor-pointer">&lsaquo;</button>' +
                            '<button type="button" data-cal-nav="1" data-cal-prefix="' + prefix + '" class="cal-nav-btn w-7 h-7 rounded-lg border border-line bg-canvas hover:bg-neutral-100 text-xs text-ink cursor-pointer">&rsaquo;</button>' +
                        '</div>' +
                    '</div>' +
                    '<div class="grid grid-cols-7 gap-1 text-center text-[10px] font-medium text-muted pb-1">' +
                        '<div>Su</div><div>Mo</div><div>Tu</div><div>We</div><div>Th</div><div>Fr</div><div>Sa</div>' +
                    '</div>' +
                    '<div class="grid grid-cols-7 gap-1">' + dayCells + '</div>' +
                    '<div class="pt-2 border-t border-line flex items-center justify-between text-[11px]">' +
                        '<span class="text-muted">Selected Date</span>' +
                        '<span class="font-semibold text-ink">' + escapeHtml(formatNiceDate(selectedDate)) + '</span>' +
                    '</div>' +
                '</div>' +

                '<div class="p-4 rounded-2xl border border-line bg-surface space-y-3">' +
                    '<div class="flex items-center justify-between">' +
                        '<div><div class="text-[10px] uppercase tracking-wider text-muted">Selected Time</div><div class="text-base font-semibold tabular-nums text-ink">' + escapeHtml(selectedTime) + ' IST</div></div>' +
                        '<div class="inline-flex p-0.5 rounded-xl bg-canvas border border-line">' +
                            '<button type="button" data-clk-prefix="' + prefix + '" data-clk-ampm="AM" class="clk-ampm-btn px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ' + (t.ampm === 'AM' ? 'bg-ink text-white' : 'text-muted') + '">AM</button>' +
                            '<button type="button" data-clk-prefix="' + prefix + '" data-clk-ampm="PM" class="clk-ampm-btn px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ' + (t.ampm === 'PM' ? 'bg-ink text-white' : 'text-muted') + '">PM</button>' +
                        '</div>' +
                    '</div>' +
                    '<div class="relative w-44 h-44 mx-auto rounded-full bg-canvas border border-line">' +
                        '<div style="transform:translate(-50%,-100%) rotate(' + handAngle + 'deg);transform-origin:bottom center;" class="absolute left-1/2 top-1/2 w-0.5 h-12 bg-ink rounded-full pointer-events-none transition-transform duration-200"></div>' +
                        '<div class="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-ink pointer-events-none"></div>' +
                        dialButtons +
                    '</div>' +
                    '<div class="flex items-center justify-center gap-1.5">' +
                        mins.map(function (m) {
                            var activeM = t.minute === m;
                            return '<button type="button" data-clk-prefix="' + prefix + '" data-clk-min="' + m + '" class="clk-min-btn px-2.5 py-1 rounded-lg border text-[11px] font-medium tabular-nums cursor-pointer ' + (activeM ? 'bg-ink text-white border-ink' : 'bg-canvas text-ink border-line') + '">:' + pad2(m) + '</button>';
                        }).join('') +
                    '</div>' +
                    '<div class="flex flex-wrap justify-center gap-1 pt-1">' +
                        presets.map(function (p) {
                            return '<button type="button" data-clk-prefix="' + prefix + '" data-clk-preset="' + p + '" class="clk-preset-btn px-2 py-0.5 rounded-full border border-line bg-canvas hover:bg-neutral-100 text-[10px] font-medium text-muted hover:text-ink cursor-pointer">' + p + '</button>';
                        }).join('') +
                    '</div>' +
                '</div>' +
            '</div>'
        );
    }

    function bindModernSchedulerWidget(container, prefix, getDate, setDate, getTime, setTime, reRender) {
        container.querySelectorAll('.cal-nav-btn[data-cal-prefix="' + prefix + '"]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var dir = Number(btn.getAttribute('data-cal-nav'));
                var st = calViewState[prefix];
                st.month += dir;
                if (st.month < 0) { st.month = 11; st.year -= 1; }
                if (st.month > 11) { st.month = 0; st.year += 1; }
                reRender();
            });
        });
        container.querySelectorAll('.cal-day-btn[data-cal-prefix="' + prefix + '"]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                setDate(btn.getAttribute('data-cal-date'));
                reRender();
            });
        });
        container.querySelectorAll('.clk-hour-btn[data-clk-prefix="' + prefix + '"]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var t = parseClockTime(getTime());
                setTime(formatClockTime(Number(btn.getAttribute('data-clk-hour')), t.minute, t.ampm));
                reRender();
            });
        });
        container.querySelectorAll('.clk-min-btn[data-clk-prefix="' + prefix + '"]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var t = parseClockTime(getTime());
                setTime(formatClockTime(t.hour, Number(btn.getAttribute('data-clk-min')), t.ampm));
                reRender();
            });
        });
        container.querySelectorAll('.clk-ampm-btn[data-clk-prefix="' + prefix + '"]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var t = parseClockTime(getTime());
                setTime(formatClockTime(t.hour, t.minute, btn.getAttribute('data-clk-ampm')));
                reRender();
            });
        });
        container.querySelectorAll('.clk-preset-btn[data-clk-prefix="' + prefix + '"]').forEach(function (btn) {
            btn.addEventListener('click', function () {
                setTime(btn.getAttribute('data-clk-preset'));
                reRender();
            });
        });
    }

    function renderInterviewHub(container) {
        var c = activeCandidate;
        var env = c.envChecklist;
        var doneEnv = Object.values(env).filter(Boolean).length;
        var iv = activeInterview && activeInterview.status !== 'cancelled' ? activeInterview : null;
        var parts = getDeadlineParts(c.round2DeadlineAt);

        var allowSched = canEmployeeSchedule(c, iv);
        var statusBannerHtml = '';
        if (iv) {
            var isConfirmed = iv.status === 'confirmed' || iv.status === 'rescheduled';
            var isReschedReq = iv.status === 'reschedule_requested';
            var meetHref = normalizeExternalUrl(iv.meetingLink);
            statusBannerHtml =
                '<div class="e-card p-5 ' + (isConfirmed ? 'border-emerald-500/40 bg-emerald-500/5' : 'border-amber-500/40 bg-amber-500/5') + ' flex flex-col sm:flex-row sm:items-center justify-between gap-4">' +
                    '<div class="space-y-1 min-w-0">' +
                        '<div class="text-[11px] font-semibold uppercase tracking-wider ' + (isConfirmed ? 'text-emerald-600' : 'text-amber-600') + '">' +
                            (iv.status === 'confirmed' ? 'Confirmed by Admin' : (iv.status === 'rescheduled' ? 'Rescheduled &amp; Confirmed by Admin' : (isReschedReq ? 'Reschedule Requested by Admin — Please Pick a New Slot' : 'Under Review — Awaiting Admin Confirmation'))) +
                        '</div>' +
                        '<div class="text-base font-semibold text-ink">' + escapeHtml(formatNiceDate(iv.scheduledDate)) + ' &middot; ' + escapeHtml(iv.scheduledTime) + ' IST</div>' +
                        '<div class="text-xs text-muted">Panel: ' + escapeHtml(iv.interviewer || 'Vforever Tech Panel') + (iv.adminNote ? ' &middot; Note: ' + escapeHtml(iv.adminNote) : '') + '</div>' +
                        (isConfirmed && meetHref ? '<div class="text-[11px] text-muted truncate">Meet Link: <a href="' + escapeHtml(meetHref) + '" target="_blank" rel="noopener noreferrer" class="underline text-ink">' + escapeHtml(meetHref) + '</a></div>' : '') +
                    '</div>' +
                    '<div class="flex flex-wrap gap-2 shrink-0">' +
                        (isConfirmed ? '<button type="button" id="downloadIcsBtn" class="px-3.5 py-2 rounded-lg bg-surface hover:bg-neutral-50 border border-line text-xs font-medium text-ink cursor-pointer">Download .ics</button>' : '') +
                        (isConfirmed && meetHref ? '<button type="button" id="joinMeetBtn" data-meet-url="' + escapeHtml(meetHref) + '" class="px-4 py-2 rounded-lg brand-grad text-xs font-semibold cursor-pointer">Join Meet &rarr;</button>' : '') +
                        (!isConfirmed ? '<button type="button" id="cancelSlotBtn" class="px-3.5 py-2 rounded-lg bg-surface hover:bg-red-500/10 border border-line text-xs font-medium text-red-600 cursor-pointer">Cancel Request</button>' : '') +
                    '</div>' +
                '</div>';
        }

        container.innerHTML =
            '<div class="space-y-5 anim-enter">' +
                '<div class="e-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">' +
                    '<div>' +
                        '<div class="flex flex-wrap items-center gap-2">' +
                            '<h1 class="text-base font-semibold text-ink">Round 2 — Live Interview Schedule</h1>' +
                            '<span class="text-[10px] font-medium px-2.5 py-0.5 rounded-full border ' + getStatusBadgeClass(c.round2Status) + '">' + escapeHtml(c.round2Status) + '</span>' +
                        '</div>' +
                        '<p class="text-xs text-muted mt-1">' + escapeHtml(portalSettings.round2Instructions || 'Choose your preferred date and time below. Your request goes to Admin for confirmation.') + '</p>' +
                    '</div>' +
                    (!isScheduleActiveOrDone(c, iv)
                        ? '<div class="px-3.5 py-2 rounded-xl bg-canvas border border-line shrink-0"><div class="text-[10px] text-muted">Window Remaining</div><div class="live-countdown-timer text-xs font-semibold tabular-nums text-ink">' + escapeHtml(parts.formatted) + '</div></div>'
                        : '<div class="px-3.5 py-2 rounded-xl bg-canvas border border-line shrink-0"><div class="text-[10px] text-muted">Schedule Status</div><div class="text-xs font-semibold text-emerald-600 capitalize">' + escapeHtml(iv ? iv.status.replace('_', ' ') : c.round2Status) + '</div></div>') +
                '</div>' +

                statusBannerHtml +

                (allowSched
                    ? '<div class="e-card p-5 space-y-4">' +
                          '<div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">' +
                              '<div>' +
                                  '<h2 class="text-sm font-semibold text-ink">' + (iv ? 'Pick a New Date &amp; Time' : 'Pick Your Preferred Date &amp; Time') + '</h2>' +
                                  '<p class="text-xs text-muted">Select a date from the calendar and set your preferred time on the clock.</p>' +
                              '</div>' +
                              '<button type="button" id="empSubmitScheduleBtn" class="px-5 py-2.5 rounded-lg brand-grad text-xs font-semibold cursor-pointer shrink-0">' + (iv ? 'Submit New Request' : 'Request Interview Slot') + '</button>' +
                          '</div>' +
                          renderModernSchedulerWidget('emp', empSchedDate, empSchedTime) +
                      '</div>'
                    : '') +

                '<div class="grid grid-cols-1 md:grid-cols-2 gap-5">' +
                    '<div class="e-card p-5 space-y-3">' +
                        '<div class="flex items-center justify-between">' +
                            '<h3 class="text-xs font-semibold text-ink">Pre-Flight System Check</h3>' +
                            '<button type="button" id="runSysCheckBtn" class="px-3 py-1.5 rounded-xl bg-ink hover:bg-neutral-800 text-white text-[11px] font-medium cursor-pointer">Run Check</button>' +
                        '</div>' +
                        '<div id="sysCheckOutput" class="text-xs text-muted bg-canvas border border-line rounded-xl p-3 leading-relaxed">' +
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
            '</div>';

        bindModernSchedulerWidget(
            container,
            'emp',
            function () { return empSchedDate; },
            function (d) { empSchedDate = d; },
            function () { return empSchedTime; },
            function (t) { empSchedTime = t; },
            function () { renderInterviewHub(document.getElementById('tabContent')); }
        );

        var submitBtn = document.getElementById('empSubmitScheduleBtn');
        if (submitBtn) {
            submitBtn.addEventListener('click', async function () {
                submitBtn.disabled = true;
                try {
                    var res = await apiJson('/api/interview/request', {
                        method: 'POST',
                        body: JSON.stringify({ cid: activeCID, scheduledDate: empSchedDate, scheduledTime: empSchedTime })
                    });
                    activeInterview = res.interview;
                    activeCandidate.round2Status = res.round2Status || 'Under Review';
                    updateAlertBadge();
                    renderInterviewHub(document.getElementById('tabContent'));
                    playUiSound('book');
                    showToast('Schedule submitted for Admin review.');
                } catch (err) {
                    playUiSound('error');
                    showToast(err.message || 'Could not submit schedule.');
                } finally {
                    submitBtn.disabled = false;
                }
            });
        }

        var joinMeetBtn = document.getElementById('joinMeetBtn');
        if (joinMeetBtn) {
            joinMeetBtn.addEventListener('click', function () {
                var url = joinMeetBtn.getAttribute('data-meet-url');
                if (!url) return showToast('Meeting link not added yet.');
                playUiSound('book');
                window.open(url, '_blank', 'noopener,noreferrer');
            });
        }

        var icsBtn = document.getElementById('downloadIcsBtn');
        if (icsBtn && iv) {
            icsBtn.addEventListener('click', function () {
                downloadSlotIcs({ slotDate: iv.scheduledDate, timeWindow: iv.scheduledTime, interviewer: iv.interviewer, meetingLink: iv.meetingLink });
            });
        }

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

        var cancelBtn = document.getElementById('cancelSlotBtn');
        if (cancelBtn) {
            cancelBtn.addEventListener('click', async function () {
                try {
                    var res = await apiJson('/api/interview/cancel', { method: 'POST', body: JSON.stringify({ cid: activeCID }) });
                    activeInterview = null;
                    activeCandidate.round2Status = res.round2Status || 'Yet to Schedule';
                    updateAlertBadge();
                    renderInterviewHub(document.getElementById('tabContent'));
                    showToast('Interview request cancelled.');
                } catch (err) { showToast('Could not cancel.'); }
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
            '<button type="button" data-env="' + key + '" class="env-check-btn w-full flex items-center gap-3 p-2.5 rounded-xl border text-left cursor-pointer ' + (checked ? 'bg-canvas border-neutral-300' : 'bg-surface border-line hover:bg-canvas') + '">' +
                '<div class="w-4 h-4 rounded flex items-center justify-center shrink-0 ' + (checked ? 'bg-ink text-white' : 'bg-surface border border-neutral-300') + '">' +
                    (checked ? '<svg class="w-3 h-3" fill="none" stroke="currentColor" stroke-width="3" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/></svg>' : '') +
                '</div>' +
                '<span class="text-xs ' + (checked ? 'text-muted line-through' : 'text-ink') + '">' + label + '</span>' +
            '</button>'
        );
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
    function renderTicketThreadHtml(t) {
        var msgs = Array.isArray(t.messages) ? t.messages : [];
        if (!msgs.length && t.adminReply) {
            msgs = [{ senderRole: 'admin', senderName: 'Hiring Team', message: t.adminReply, createdAt: t.repliedAt }];
        }
        if (!msgs.length) {
            return '<div class="text-[11px] text-subtle">Awaiting response from Hiring Support Team</div>';
        }
        return '<div class="space-y-2 pt-2 border-t border-line">' +
            msgs.map(function (m) {
                var isAdmin = m.senderRole === 'admin';
                var dt = m.createdAt ? new Date(m.createdAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
                return '<div class="p-2.5 rounded-xl border text-xs ' + (isAdmin ? 'bg-emerald-500/5 border-emerald-500/30' : 'bg-canvas border-line') + '">' +
                    '<div class="flex items-center justify-between gap-2 mb-1">' +
                        '<span class="text-[10px] font-semibold uppercase tracking-wider ' + (isAdmin ? 'text-emerald-600' : 'text-ink') + '">' + escapeHtml(m.senderName || (isAdmin ? 'Hiring Team' : 'You')) + '</span>' +
                        '<span class="text-[10px] text-muted tabular-nums">' + escapeHtml(dt) + '</span>' +
                    '</div>' +
                    '<p class="text-xs text-ink leading-relaxed whitespace-pre-wrap">' + escapeHtml(m.message) + '</p>' +
                '</div>';
            }).join('') +
        '</div>';
    }

    function renderHelpDesk(container) {
        var ticketsHtml = candidateTickets.length
            ? candidateTickets.map(function (t) {
                var created = t.createdAt ? new Date(t.createdAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
                var canReply = t.status === 'open' || t.status === 'in_progress';
                return (
                    '<div class="e-card p-4 space-y-2.5">' +
                        '<div class="flex items-center justify-between gap-2">' +
                            '<div class="flex items-center gap-2"><span class="text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full border ' + (t.type === 'complaint' ? 'bg-red-500/10 text-red-600 border-red-500/30' : 'bg-canvas text-ink border-line') + '">' + escapeHtml(t.type) + '</span><span class="text-[10px] font-medium px-2 py-0.5 rounded-full border ' + getStatusBadgeClass(t.status) + '">' + escapeHtml(t.status.replace('_', ' ')) + '</span></div>' +
                            '<span class="text-[11px] text-muted tabular-nums">' + escapeHtml(created) + '</span>' +
                        '</div>' +
                        '<div class="text-xs font-semibold text-ink">' + escapeHtml(t.subject) + '</div>' +
                        '<p class="text-xs text-muted leading-relaxed whitespace-pre-wrap">' + escapeHtml(t.message) + '</p>' +
                        renderTicketThreadHtml(t) +
                        (canReply
                            ? '<div class="flex gap-2 pt-1">' +
                                  '<input type="text" id="empTicketReply-' + t.id + '" placeholder="Write a follow-up reply..." class="flex-1 bg-canvas border border-line focus:bg-surface focus:border-ink rounded-xl px-3 py-1.5 text-xs text-ink outline-none" />' +
                                  '<button type="button" data-emp-reply-tid="' + t.id + '" class="emp-ticket-reply-btn px-3.5 py-1.5 rounded-xl bg-ink hover:bg-neutral-800 text-white text-xs font-medium cursor-pointer">Reply</button>' +
                              '</div>'
                            : '<div class="text-[11px] text-muted italic">This ticket is resolved.</div>') +
                    '</div>'
                );
            }).join('')
            : '<div class="e-card p-6 text-center text-xs text-muted">No queries or complaints submitted yet.</div>';

        container.innerHTML =
            '<div class="grid grid-cols-1 lg:grid-cols-12 gap-5">' +
                '<div class="lg:col-span-5 e-card p-5 space-y-4 h-fit">' +
                    '<div><h2 class="text-sm font-semibold text-ink">Hiring Support Desk</h2><p class="text-xs text-muted mt-0.5">' + escapeHtml(portalSettings.supportNote || 'Raise a query or complaint directly to our hiring team.') + '</p></div>' +
                    '<div class="grid grid-cols-2 gap-1 p-1 rounded-xl bg-canvas border border-line">' +
                        '<button type="button" id="typeQueryBtn" class="py-1.5 rounded-lg text-xs font-medium cursor-pointer ' + (supportFormType === 'query' ? 'bg-ink text-white' : 'text-muted') + '">Raise Query</button>' +
                        '<button type="button" id="typeComplaintBtn" class="py-1.5 rounded-lg text-xs font-medium cursor-pointer ' + (supportFormType === 'complaint' ? 'bg-red-700 text-white' : 'text-muted') + '">Raise Complaint</button>' +
                    '</div>' +
                    '<div><label class="block text-xs font-medium text-ink mb-1">Category</label><select id="ticketCatSel" class="w-full bg-surface border border-line rounded-xl px-3 py-2 text-xs text-ink outline-none">' +
                        ['Scheduling', 'Technical Setup', 'Evaluation', 'Role Terms', 'Other'].map(function (cat) { return '<option value="' + cat + '"' + (supportCategory === cat ? ' selected' : '') + '>' + cat + '</option>'; }).join('') +
                    '</select></div>' +
                    '<div><label class="block text-xs font-medium text-ink mb-1">Subject</label><input id="ticketSubjectInput" type="text" placeholder="Short summary..." class="w-full bg-surface border border-line rounded-xl px-3 py-2 text-xs text-ink outline-none" /></div>' +
                    '<div><label class="block text-xs font-medium text-ink mb-1">Details</label><textarea id="ticketMessageInput" rows="4" placeholder="Describe your ' + supportFormType + '..." class="w-full bg-surface border border-line rounded-xl px-3 py-2 text-xs text-ink outline-none resize-none"></textarea></div>' +
                    '<button type="button" id="submitTicketBtn" class="w-full py-2.5 rounded-xl bg-ink hover:bg-neutral-800 text-white text-xs font-medium cursor-pointer">' + (supportFormType === 'complaint' ? 'Submit Complaint' : 'Submit Query') + '</button>' +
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
                playUiSound('send');
                showToast('Submitted to Hiring Support Team.');
            } catch (err) { showToast('Submission failed.'); }
        });

        container.querySelectorAll('.emp-ticket-reply-btn').forEach(function (btn) {
            btn.addEventListener('click', async function () {
                var tid = btn.getAttribute('data-emp-reply-tid');
                var inp = document.getElementById('empTicketReply-' + tid);
                var msg = inp ? inp.value.trim() : '';
                if (!msg) return showToast('Enter a reply message.');
                try {
                    await apiJson('/api/tickets/' + tid + '/reply', {
                        method: 'POST',
                        body: JSON.stringify({ cid: activeCID, message: msg })
                    });
                    await refreshCandidateData();
                    renderHelpDesk(document.getElementById('tabContent'));
                    playUiSound('send');
                    showToast('Reply sent.');
                } catch (err) { showToast(err.message || 'Reply failed.'); }
            });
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
        setTxt('mobileBrandWordmark', s.brandName);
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

    function updateThemeButtons() {
        var isDark = document.documentElement.classList.contains('dark');
        document.querySelectorAll('.theme-toggle-btn').forEach(function (btn) {
            var icon = btn.querySelector('.theme-icon');
            var lbl = btn.querySelector('.theme-label');
            if (icon) icon.textContent = isDark ? '☀' : '☾';
            if (lbl) lbl.textContent = isDark ? 'Light' : 'Dark';
        });
    }

    function initThemeToggle() {
        updateThemeButtons();
        document.querySelectorAll('.theme-toggle-btn').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var isDark = document.documentElement.classList.toggle('dark');
                try { localStorage.setItem('vf_theme', isDark ? 'dark' : 'light'); } catch (e) {}
                updateThemeButtons();
            });
        });
    }

    /* ---------------------------------------------------------
       9. HIDDEN OPERATIONS CONSOLE (#adminShell)
       --------------------------------------------------------- */
    async function loadAndRenderAdmin() {
        try {
            adminOverview = await apiJson('/api/admin/overview', { headers: { 'x-admin-token': adminToken } });
        } catch (err) {
            showToast(err.message || 'Admin session expired.');
            signOutAll();
            return;
        }
        if (adminOverview && adminOverview.portalSettings) {
            portalSettings = Object.assign({}, portalSettings, adminOverview.portalSettings);
            applyPortalSettings();
        }
        renderAdminConsole();
    }

    function renderAdminConsole() {
        var container = document.getElementById('adminContent');
        if (!container) return;
        var cands = adminOverview.candidates || [];
        var interviews = adminOverview.interviews || [];
        var tickets = adminOverview.tickets || [];
        var pmAlerts = adminOverview.pmAlerts || [];
        var ps = Object.assign({}, portalSettings, adminOverview.portalSettings || {});
        var confirmedCount = interviews.filter(function (i) { return i.status === 'confirmed' || i.status === 'rescheduled'; }).length;
        var reviewCount = interviews.filter(function (i) { return i.status === 'under_review'; }).length;
        if (!adminSchedCid && cands.length) adminSchedCid = cands[0].cid;

        var adminTitles = { candidates: 'Candidates & Access', slots: 'Interview Schedule', alerts: 'Forced PM Alerts', tickets: 'Support Inbox', content: 'Portal CMS', emp: 'Employees (/emp)' };
        var adminTitleEl = document.getElementById('adminPageTitle');
        if (adminTitleEl) adminTitleEl.textContent = adminTitles[adminSubTab] || 'Admin Console';
        document.querySelectorAll('.admin-side-btn').forEach(function (btn) {
            btn.classList.toggle('active', btn.getAttribute('data-admin-nav') === adminSubTab);
        });

        var navHtml =
            '<div class="flex lg:hidden flex-wrap items-center justify-between gap-2">' +
                '<div class="flex flex-wrap gap-1.5 bg-surface border border-line rounded-2xl p-1.5 w-full">' +
                    [
                        { id: 'candidates', label: 'Candidates (' + cands.length + ')' },
                        { id: 'slots', label: 'Schedule (' + interviews.length + ')' },
                        { id: 'alerts', label: 'PM Alerts (' + pmAlerts.length + ')' },
                        { id: 'tickets', label: 'Tickets (' + tickets.length + ')' },
                        { id: 'content', label: 'CMS' },
                        { id: 'emp', label: 'Employees (/emp)' }
                    ].map(function (t) {
                        var active = adminSubTab === t.id;
                        return '<button type="button" data-admin-tab="' + t.id + '" class="admin-subtab-btn px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer ' + (active ? 'bg-ink text-white' : 'text-muted hover:text-ink') + '">' + t.label + '</button>';
                    }).join('') +
                '</div>' +
            '</div>';

        if (adminSubTab === 'emp') {
            container.innerHTML = navHtml + '<div id="empAdminMount" class="space-y-5"></div>';
            container.querySelectorAll('.admin-subtab-btn').forEach(function (btn) {
                btn.addEventListener('click', function () {
                    adminSubTab = btn.getAttribute('data-admin-tab');
                    renderAdminConsole();
                });
            });
            if (typeof window.renderEmpAdminModule === 'function') {
                window.renderEmpAdminModule(document.getElementById('empAdminMount'), adminToken, apiJson, showToast, escapeHtml, playUiSound);
            }
            return;
        }

        var statsHtml =
            '<div class="grid grid-cols-2 lg:grid-cols-4 gap-3">' +
                '<div class="e-card p-4 border-l-[3px] border-l-[var(--brand)]"><div class="text-[11px] font-semibold uppercase tracking-wider text-muted">Total Candidates</div><div class="text-2xl font-bold tabular-nums mt-1 text-ink">' + cands.length + '</div></div>' +
                '<div class="e-card p-4 border-l-[3px] border-l-emerald-500"><div class="text-[11px] font-semibold uppercase tracking-wider text-muted">Schedule (Rev / Conf)</div><div class="text-2xl font-bold tabular-nums mt-1 text-ink">' + reviewCount + ' / ' + confirmedCount + '</div></div>' +
                '<div class="e-card p-4 border-l-[3px] border-l-amber-500"><div class="text-[11px] font-semibold uppercase tracking-wider text-muted">Open Queries</div><div class="text-2xl font-bold tabular-nums mt-1 text-ink">' + tickets.filter(function (t) { return t.type === 'query' && t.status !== 'resolved'; }).length + '</div></div>' +
                '<div class="e-card p-4 border-l-[3px] border-l-rose-500"><div class="text-[11px] font-semibold uppercase tracking-wider text-muted">Open Complaints</div><div class="text-2xl font-bold tabular-nums mt-1 text-ink">' + tickets.filter(function (t) { return t.type === 'complaint' && t.status !== 'resolved'; }).length + '</div></div>' +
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
                var bookedIv = interviews.find(function (iv) { return iv.cid === c.cid && iv.status !== 'cancelled'; });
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
                                '<div class="px-2.5 py-1 rounded border text-xs font-medium ' + (bookedIv ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30' : 'bg-amber-500/10 text-amber-600 border-amber-500/30') + '">' + (bookedIv ? escapeHtml(formatNiceDate(bookedIv.scheduledDate)) + ' · ' + escapeHtml(bookedIv.scheduledTime) + ' (' + escapeHtml(bookedIv.status.replace('_', ' ')) + ')' : 'Not Scheduled') + '</div>' +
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
            var schedCandOpts = cands.map(function (c) {
                return '<option value="' + escapeHtml(c.cid) + '"' + (adminSchedCid === c.cid ? ' selected' : '') + '>' + escapeHtml(c.fullName) + ' (CID ' + escapeHtml(c.cid) + ')</option>';
            }).join('');
            bodyHtml =
                '<div class="space-y-5">' +
                    '<div class="e-card p-5 space-y-4">' +
                        '<div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">' +
                            '<div><h2 class="text-sm font-semibold text-ink">Schedule / Reschedule Interview (Modern Calendar &amp; Clock)</h2><p class="text-xs text-muted">Select candidate, pick date &amp; time on calendar/clock, and confirm or reschedule directly.</p></div>' +
                        '</div>' +
                        '<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">' +
                            '<div><label class="block text-[10px] text-muted mb-1">Candidate</label><select id="adminSchedCidSel" class="w-full border border-line rounded-xl px-2.5 py-2 text-xs bg-surface">' + schedCandOpts + '</select></div>' +
                            '<div><label class="block text-[10px] text-muted mb-1">Interviewer / Panel</label><input id="adminSchedInt" type="text" value="Vforever Tech Panel" class="w-full border border-line rounded-xl px-2.5 py-2 text-xs bg-surface" /></div>' +
                            '<div><label class="block text-[10px] text-muted mb-1">Meeting Link</label><input id="adminSchedMeet" type="url" placeholder="https://meet.google.com/..." class="w-full border border-line rounded-xl px-2.5 py-2 text-xs bg-surface" /></div>' +
                            '<div><label class="block text-[10px] text-muted mb-1">Status</label><select id="adminSchedStatus" class="w-full border border-line rounded-xl px-2.5 py-2 text-xs bg-surface"><option value="confirmed">Confirm Schedule</option><option value="rescheduled">Rescheduled &amp; Confirmed</option><option value="reschedule_requested">Ask Employee to Reschedule</option><option value="cancelled">Reject / Cancel</option></select></div>' +
                        '</div>' +
                        renderModernSchedulerWidget('admin', adminSchedDate, adminSchedTime) +
                        '<div class="grid grid-cols-1 sm:grid-cols-12 gap-2.5">' +
                            '<input id="adminSchedNote" type="text" placeholder="Optional note for candidate..." class="sm:col-span-9 border border-line rounded-xl px-3 py-2 text-xs bg-surface outline-none" />' +
                            '<button type="button" id="adminScheduleSubmitBtn" class="sm:col-span-3 py-2 px-4 rounded-xl bg-ink text-white text-xs font-semibold cursor-pointer">Save &amp; Confirm</button>' +
                        '</div>' +
                    '</div>' +

                    '<div class="space-y-3">' +
                        '<h3 class="text-xs font-semibold uppercase tracking-wider text-muted px-1">All Candidate Interview Requests &amp; Schedules (' + interviews.length + ')</h3>' +
                        (interviews.length ? interviews.map(function (iv) {
                            var badgeCls = iv.status === 'confirmed' || iv.status === 'rescheduled'
                                ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30'
                                : (iv.status === 'under_review' ? 'bg-amber-500/10 text-amber-600 border-amber-500/30' : 'bg-canvas text-muted border-line');
                            return '<div class="e-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">' +
                                '<div class="space-y-1">' +
                                    '<div class="flex flex-wrap items-center gap-2">' +
                                        '<span class="text-xs font-semibold text-ink">' + escapeHtml(iv.candidateName || iv.cid) + ' (' + escapeHtml(iv.cid) + ')</span>' +
                                        '<span class="text-[10px] font-medium px-2 py-0.5 rounded-full border ' + badgeCls + '">' + escapeHtml(iv.status.replace('_', ' ')) + '</span>' +
                                    '</div>' +
                                    '<div class="text-xs text-ink font-medium">' + escapeHtml(formatNiceDate(iv.scheduledDate)) + ' &middot; ' + escapeHtml(iv.scheduledTime) + ' IST</div>' +
                                    '<div class="text-[11px] text-muted">Panel: ' + escapeHtml(iv.interviewer || 'Vforever Tech Panel') + (iv.meetingLink ? ' &middot; Link added' : '') + '</div>' +
                                '</div>' +
                                '<div class="flex flex-wrap items-center gap-2">' +
                                    (iv.status === 'under_review' ? '<button type="button" data-iv-confirm="' + escapeHtml(iv.cid) + '" data-iv-date="' + escapeHtml(iv.scheduledDate) + '" data-iv-time="' + escapeHtml(iv.scheduledTime) + '" class="admin-iv-confirm-btn px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-medium cursor-pointer">Confirm</button>' : '') +
                                    '<button type="button" data-iv-edit="' + escapeHtml(iv.cid) + '" data-iv-date="' + escapeHtml(iv.scheduledDate) + '" data-iv-time="' + escapeHtml(iv.scheduledTime) + '" class="admin-iv-edit-btn px-3 py-1.5 rounded-xl border border-line bg-surface text-xs font-medium text-ink cursor-pointer">Reschedule</button>' +
                                    '<button type="button" data-iv-del="' + escapeHtml(iv.cid) + '" class="admin-iv-del-btn px-3 py-1.5 rounded-xl border border-red-500/30 bg-red-500/10 text-red-600 text-xs font-medium cursor-pointer">Delete</button>' +
                                '</div>' +
                            '</div>';
                        }).join('') : '<div class="e-card p-6 text-center text-xs text-muted">No interview schedules or requests yet.</div>') +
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
                        ['all', 'query', 'complaint', 'open'].map(function (f) { return '<button type="button" data-tfilter="' + f + '" class="admin-tfilter-btn px-2.5 py-1 rounded-lg text-[11px] font-medium border cursor-pointer ' + (adminTicketFilter === f ? 'bg-ink text-white border-ink' : 'bg-surface text-muted border-line') + '">' + f.toUpperCase() + '</button>'; }).join('') +
                    '</div></div>' +
                    (filteredTickets.length ? filteredTickets.map(function (t) {
                        return '<div class="e-card p-4 space-y-2.5"><div class="flex justify-between items-center gap-2"><span class="text-xs font-semibold">' + escapeHtml(t.candidateName) + ' (' + escapeHtml(t.cid) + ') &middot; ' + escapeHtml(t.type.toUpperCase()) + '</span><div class="flex items-center gap-2"><select id="tStatus-' + t.id + '" class="border border-line rounded-lg px-2 py-0.5 text-[11px] bg-surface"><option value="open"' + (t.status === 'open' ? ' selected' : '') + '>Open</option><option value="in_progress"' + (t.status === 'in_progress' ? ' selected' : '') + '>In Progress</option><option value="resolved"' + (t.status === 'resolved' ? ' selected' : '') + '>Resolved</option></select><button type="button" data-del-ticket="' + t.id + '" class="admin-del-ticket-btn px-2 py-0.5 rounded-lg border border-red-500/30 bg-red-500/10 text-red-600 text-[11px] cursor-pointer">Delete</button></div></div><div class="text-xs font-medium">' + escapeHtml(t.subject) + '</div><p class="text-xs text-muted whitespace-pre-wrap">' + escapeHtml(t.message) + '</p>' + renderTicketThreadHtml(t) + '<div class="flex gap-2 pt-1"><input type="text" id="tReply-' + t.id + '" placeholder="Send reply to candidate..." class="flex-1 border border-line rounded-xl px-3 py-1.5 text-xs bg-surface outline-none" /><button type="button" data-tid="' + t.id + '" class="admin-reply-btn px-3.5 py-1.5 rounded-xl bg-ink text-white text-xs font-medium cursor-pointer">Send</button></div></div>';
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
                    playUiSound('save');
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

        if (adminSubTab === 'slots') {
            bindModernSchedulerWidget(
                container,
                'admin',
                function () { return adminSchedDate; },
                function (d) { adminSchedDate = d; },
                function () { return adminSchedTime; },
                function (t) { adminSchedTime = t; },
                function () { renderAdminConsole(); }
            );
            var cidSel = document.getElementById('adminSchedCidSel');
            if (cidSel) {
                cidSel.addEventListener('change', function () { adminSchedCid = cidSel.value; });
            }
            var schedSubmitBtn = document.getElementById('adminScheduleSubmitBtn');
            if (schedSubmitBtn) {
                schedSubmitBtn.addEventListener('click', async function () {
                    var payload = {
                        cid: document.getElementById('adminSchedCidSel').value,
                        scheduledDate: adminSchedDate,
                        scheduledTime: adminSchedTime,
                        interviewer: document.getElementById('adminSchedInt').value.trim(),
                        meetingLink: normalizeExternalUrl(document.getElementById('adminSchedMeet').value),
                        status: document.getElementById('adminSchedStatus').value,
                        adminNote: document.getElementById('adminSchedNote').value.trim()
                    };
                    if (!payload.cid) return showToast('Select a candidate.');
                    try {
                        await apiJson('/api/admin/interview', { method: 'POST', headers: { 'x-admin-token': adminToken }, body: JSON.stringify(payload) });
                        playUiSound('book');
                        showToast('Interview scheduled & confirmed.');
                        await loadAndRenderAdmin();
                    } catch (err) { playUiSound('error'); showToast(err.message || 'Schedule failed.'); }
                });
            }
            container.querySelectorAll('.admin-iv-confirm-btn').forEach(function (btn) {
                btn.addEventListener('click', async function () {
                    var cid = btn.getAttribute('data-iv-confirm');
                    var dt = btn.getAttribute('data-iv-date');
                    var tm = btn.getAttribute('data-iv-time');
                    var existingIv = (adminOverview.interviews || []).find(function (x) { return x.cid === cid; }) || {};
                    var meetEl = document.getElementById('adminSchedMeet');
                    var meetUrl = normalizeExternalUrl(existingIv.meetingLink || (meetEl ? meetEl.value : ''));
                    await apiJson('/api/admin/interview', { method: 'POST', headers: { 'x-admin-token': adminToken }, body: JSON.stringify({ cid: cid, scheduledDate: dt, scheduledTime: tm, meetingLink: meetUrl, status: 'confirmed' }) });
                    playUiSound('book');
                    showToast('Confirmed interview for ' + cid);
                    await loadAndRenderAdmin();
                });
            });
            container.querySelectorAll('.admin-iv-edit-btn').forEach(function (btn) {
                btn.addEventListener('click', function () {
                    adminSchedCid = btn.getAttribute('data-iv-edit');
                    adminSchedDate = btn.getAttribute('data-iv-date') || adminSchedDate;
                    adminSchedTime = btn.getAttribute('data-iv-time') || adminSchedTime;
                    renderAdminConsole();
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                    showToast('Loaded ' + adminSchedCid + ' into Calendar & Clock.');
                });
            });
            container.querySelectorAll('.admin-iv-del-btn').forEach(function (btn) {
                btn.addEventListener('click', async function () {
                    var cid = btn.getAttribute('data-iv-del');
                    await apiJson('/api/admin/interview/' + encodeURIComponent(cid), { method: 'DELETE', headers: { 'x-admin-token': adminToken } });
                    showToast('Schedule deleted.');
                    await loadAndRenderAdmin();
                });
            });
        }

        container.querySelectorAll('.admin-tfilter-btn').forEach(function (btn) {
            btn.addEventListener('click', function () { adminTicketFilter = btn.getAttribute('data-tfilter'); renderAdminConsole(); });
        });

        container.querySelectorAll('.admin-reply-btn').forEach(function (btn) {
            btn.addEventListener('click', async function () {
                var tid = btn.getAttribute('data-tid');
                await apiJson('/api/admin/tickets/' + tid, { method: 'PUT', headers: { 'x-admin-token': adminToken }, body: JSON.stringify({ status: document.getElementById('tStatus-' + tid).value, adminReply: document.getElementById('tReply-' + tid).value.trim() }) });
                playUiSound('send');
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
                    playUiSound('send');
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
                    playUiSound('save');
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

        var empRefBtn = document.getElementById('empRefreshBtn');
        if (empRefBtn) {
            empRefBtn.addEventListener('click', async function () {
                await Promise.all([refreshCandidateData(), loadPortalSettings(), checkAndShowPendingPmAlerts()]);
                renderActiveTab();
                playUiSound('save');
                showToast('Workspace synced.');
            });
        }

        document.getElementById('adminSignOutBtn').addEventListener('click', signOutAll);
        var amOut = document.getElementById('adminMobileSignOutBtn');
        if (amOut) amOut.addEventListener('click', signOutAll);
        document.getElementById('adminRefreshBtn').addEventListener('click', async function () { await loadAndRenderAdmin(); showToast('Synced.'); });
        document.querySelectorAll('.admin-side-btn').forEach(function (btn) {
            btn.addEventListener('click', function () {
                adminSubTab = btn.getAttribute('data-admin-nav');
                renderAdminConsole();
            });
        });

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
                    playUiSound('send');
                    showToast('Response sent to your Product Manager.');
                    showNextForcedPmAlert();
                } catch (err) {
                    showToast(err.message || 'Failed to submit response.');
                } finally {
                    pmSubmitBtn.disabled = false;
                }
            });
        }

        initThemeToggle();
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
