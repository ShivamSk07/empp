(function () {
    'use strict';

    var SESSION_KEY = 'vforever_emp_session_v1';
    var ADMIN_SESSION_KEY = 'vforever_portal_session_v9';
    var activeEmpId = null;
    var empData = null;
    var empAlerts = [];
    var empTickets = [];
    var empLogs = [];
    var empConfig = { brandName: 'Vforever', portalTitle: 'People & Pre-Joining', announcementBanner: '', clauses: [], quiz: [] };
    var stageDefs = [];
    var activeTab = 'overview';
    var subTabs = { kyc: 'identity', bgv: 'academics', compliance: 'legal', it: 'hardware' };
    var orientDate = '2026-12-20';
    var orientTime = '11:00 AM';
    var calState = { year: 2026, month: 11 };
    var quizAnswers = {};
    var lastSyncSig = '';
    var syncTimer = null;
    var _countdownTimer = null;
    var toastTimer = null;
    var _lockedSoundTimer = null;
    var _audioCtx = null;
    var SECTION_CURSOR_COLORS = {
        overview: '#6366F1',
        erp: '#14B8A6',
        profile: '#818CF8',
        kyc: '#06B6D4',
        bgv: '#8B5CF6',
        payroll: '#10B981',
        compliance: '#F59E0B',
        it: '#38BDF8',
        tasks: '#EC4899',
        orientation: '#14B8A6',
        offer: '#22C55E',
        support: '#F97316'
    };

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
                gain.gain.exponentialRampToValueAtTime(vol || 0.07, now + start + 0.015);
                gain.gain.exponentialRampToValueAtTime(0.001, now + start + dur);
                osc.connect(gain);
                gain.connect(_audioCtx.destination);
                osc.start(now + start);
                osc.stop(now + start + dur + 0.02);
            };
            if (type === 'send') { playTone(587.33, 0, 0.1, 0.06, 'sine'); playTone(880, 0.07, 0.15, 0.07, 'sine'); }
            else if (type === 'book') { playTone(523.25, 0, 0.11, 0.06, 'triangle'); playTone(659.25, 0.08, 0.11, 0.06, 'triangle'); playTone(783.99, 0.16, 0.2, 0.07, 'triangle'); }
            else if (type === 'login') { playTone(523.25, 0, 0.09, 0.055, 'sine'); playTone(659.25, 0.07, 0.09, 0.055, 'sine'); playTone(783.99, 0.14, 0.1, 0.06, 'sine'); playTone(1046.5, 0.22, 0.22, 0.065, 'sine'); }
            else if (type === 'aww') { playTone(415.3, 0, 0.16, 0.055, 'triangle'); playTone(349.23, 0.14, 0.17, 0.055, 'triangle'); playTone(277.18, 0.29, 0.2, 0.055, 'triangle'); playTone(207.65, 0.46, 0.34, 0.05, 'sine'); }
            else if (type === 'alert') { playTone(659.25, 0, 0.12, 0.06, 'triangle'); playTone(880, 0.1, 0.12, 0.06, 'triangle'); playTone(987.77, 0.2, 0.22, 0.07, 'triangle'); }
            else if (type === 'tab') { playTone(540, 0, 0.05, 0.035, 'sine'); playTone(720, 0.035, 0.06, 0.035, 'sine'); }
            else if (type === 'click') { playTone(780, 0, 0.035, 0.03, 'sine'); }
            else if (type === 'error') { playTone(220, 0, 0.14, 0.05, 'sawtooth'); playTone(185, 0.1, 0.16, 0.05, 'sawtooth'); }
            else { playTone(660, 0, 0.08, 0.05, 'sine'); }
        } catch (e) {}
    }

    function escapeHtml(str) {
        return String(str == null ? '' : str)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    function normalizeUrl(url) {
        var u = String(url || '').trim();
        if (!u) return '';
        if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
        return u;
    }

    function pad2(n) { return n < 10 ? '0' + n : String(n); }

    function showToast(msg) {
        var c = document.getElementById('toastContainer');
        var t = document.getElementById('toastText');
        if (!c || !t) return;
        t.textContent = msg;
        c.classList.remove('toast-hidden');
        c.classList.add('toast-visible');
        if (toastTimer) clearTimeout(toastTimer);
        toastTimer = setTimeout(function () {
            c.classList.remove('toast-visible');
            c.classList.add('toast-hidden');
        }, 2800);
    }

    async function apiJson(url, opts) {
        var res = await fetch(url, Object.assign({ headers: { 'Content-Type': 'application/json' } }, opts || {}));
        var data = await res.json().catch(function () { return {}; });
        if (!res.ok) {
            var err = new Error(data.message || data.error || 'Request failed');
            err.status = res.status;
            throw err;
        }
        return data;
    }

    function initTheme() {
        document.documentElement.classList.remove('dark');
        try { localStorage.setItem('vf_theme', 'light'); } catch (e) {}
    }

    function updateCursorSectionColor() {
        var inner = document.getElementById('empCustomCursorInner');
        if (inner) inner.style.color = '#0A0A0A';
    }

    function initCustomCursor() {
        var cursor = document.getElementById('empCustomCursor');
        var inner = document.getElementById('empCustomCursorInner');
        if (!cursor || !inner) return;
        if (!window.matchMedia || !window.matchMedia('(pointer: fine) and (hover: hover)').matches) return;
        document.body.classList.add('custom-cursor-active');
        inner.style.color = '#0A0A0A';

        document.addEventListener('mousemove', function (e) {
            cursor.style.opacity = '1';
            cursor.style.transform = 'translate3d(' + (e.clientX - 4) + 'px, ' + (e.clientY - 3) + 'px, 0)';
            var target = e.target;
            var lockedEl = target && target.closest ? target.closest('button:disabled, input:disabled, textarea:disabled, select:disabled, [data-locked="true"]') : null;
            var interEl = target && target.closest ? target.closest('button:not(:disabled), a, select:not(:disabled), input:not(:disabled), textarea:not(:disabled), [role="button"], .emp-jump-btn, .emp-nav-btn, .emp-sheet-nav, .cursor-pointer') : null;
            cursor.classList.toggle('is-locked', Boolean(lockedEl));
            cursor.classList.toggle('is-hover', Boolean(interEl && !lockedEl));
        }, { passive: true });

        document.addEventListener('mousedown', function () { cursor.classList.add('is-down'); }, { passive: true });
        document.addEventListener('mouseup', function () { cursor.classList.remove('is-down'); }, { passive: true });
        document.addEventListener('mouseleave', function () { cursor.style.opacity = '0'; });
    }

    function getStageBadgeClass(st) {
        if (st === 'verified' || st === 'approved' || st === 'provisioned' || st === 'confirmed' || st === 'rescheduled' || st === 'skipped') {
            return 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30';
        }
        if (st === 'submitted' || st === 'under_review' || st === 'in_progress' || st === 'open') {
            return 'bg-amber-500/10 text-amber-600 border-amber-500/30';
        }
        if (st === 'rejected' || st === 'revision_needed' || st === 'reschedule_requested' || st === 'cancelled') {
            return 'bg-red-500/10 text-red-600 border-red-500/30';
        }
        return 'bg-canvas text-muted border-line';
    }

    function computeComplianceStats(emp) {
        var st = emp.stageStatuses || {};
        var total = stageDefs.length || 12;
        var done = 0;
        var firstPending = null;
        stageDefs.forEach(function (sd) {
            var cur = (st[sd.key] && st[sd.key].status) || 'pending';
            if (cur === 'verified' || cur === 'skipped') done++;
            else if (!firstPending) firstPending = sd;
        });
        return {
            done: done,
            total: total,
            pct: Math.round((done / total) * 100),
            pendingCount: total - done,
            firstPending: firstPending,
            day1Cleared: done === total && emp.offerData && emp.offerData.accepted
        };
    }

    function isEmployeePortalMode(emp) {
        if (!emp) return false;
        var mode = (emp.accessControls && emp.accessControls.employeePortalMode) || 'auto';
        if (mode === 'force_open') return true;
        if (mode === 'force_lock') return false;
        return Boolean(computeComplianceStats(emp).day1Cleared);
    }

    function pad2(n) { return n < 10 ? '0' + n : String(n); }

    function getJoiningCountdownParts(joiningDateStr) {
        if (!joiningDateStr) return null;
        var target = new Date(String(joiningDateStr).trim() + 'T00:00:00');
        if (isNaN(target.getTime())) return null;
        var diff = target.getTime() - Date.now();
        if (diff <= 0) {
            return { arrived: true, days: 0, hours: 0, mins: 0, secs: 0 };
        }
        var totalSec = Math.floor(diff / 1000);
        var days = Math.floor(totalSec / 86400);
        var hours = Math.floor((totalSec % 86400) / 3600);
        var mins = Math.floor((totalSec % 3600) / 60);
        var secs = totalSec % 60;
        return { arrived: false, days: days, hours: hours, mins: mins, secs: secs };
    }

    function updateJoiningCountdowns() {
        if (!empData) return;
        var parts = getJoiningCountdownParts(empData.joiningDate);
        document.querySelectorAll('[data-joining-countdown]').forEach(function (box) {
            if (!parts) {
                box.innerHTML = '<span class="text-xs text-muted">Date TBD</span>';
                return;
            }
            if (parts.arrived) {
                box.innerHTML = '<span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-xs font-bold text-emerald-300">&#9679; Joining Day Arrived!</span>';
                return;
            }
            box.innerHTML =
                '<div class="grid grid-cols-4 gap-2 text-center tabular-nums">' +
                    '<div class="px-2.5 py-2 rounded-xl bg-canvas border border-line"><div class="text-base sm:text-lg font-bold text-ink">' + pad2(parts.days) + '</div><div class="text-[9px] uppercase tracking-wider text-muted font-semibold">Days</div></div>' +
                    '<div class="px-2.5 py-2 rounded-xl bg-canvas border border-line"><div class="text-base sm:text-lg font-bold text-ink">' + pad2(parts.hours) + '</div><div class="text-[9px] uppercase tracking-wider text-muted font-semibold">Hrs</div></div>' +
                    '<div class="px-2.5 py-2 rounded-xl bg-canvas border border-line"><div class="text-base sm:text-lg font-bold text-ink">' + pad2(parts.mins) + '</div><div class="text-[9px] uppercase tracking-wider text-muted font-semibold">Min</div></div>' +
                    '<div class="px-2.5 py-2 rounded-xl bg-canvas border border-line"><div class="text-base sm:text-lg font-bold text-[var(--brand)]">' + pad2(parts.secs) + '</div><div class="text-[9px] uppercase tracking-wider text-muted font-semibold">Sec</div></div>' +
                '</div>';
        });
    }

    function ensureCountdownTimer() {
        updateJoiningCountdowns();
        if (_countdownTimer) clearInterval(_countdownTimer);
        _countdownTimer = setInterval(updateJoiningCountdowns, 1000);
    }

    function renderJoiningCountdownCard(joiningDateStr) {
        return '<div class="e-card p-5 space-y-3">' +
            '<div class="flex items-center justify-between gap-2">' +
                '<div><h2 class="text-sm font-bold text-ink">Joining Countdown</h2><p class="text-[11px] text-muted">Target Date: <strong class="text-ink">' + escapeHtml(joiningDateStr || 'TBD') + '</strong></p></div>' +
                '<span class="px-2 py-0.5 rounded-full bg-[var(--brand-soft)] text-[var(--brand)] text-[10px] font-semibold">Live</span>' +
            '</div>' +
            '<div data-joining-countdown="1"></div>' +
        '</div>';
    }

    function getAccessState(emp) {
        var ac = (emp && emp.accessControls) || {};
        var st = ac.accountState || 'active';
        var customMsg = (ac.lockReason && ac.lockReason.trim()) || (ac.holdBanner && ac.holdBanner.text && ac.holdBanner.text.trim()) || (emp && emp.adminRemarks && emp.adminRemarks.trim()) || '';
        if (st === 'pipeline_closed') {
            return { restricted: true, badge: 'Pipeline Closed', title: 'Hiring Pipeline Temporarily Closed', message: customMsg || 'Your hiring pipeline is temporarily closed by the Administrator. Please check back later or contact HR.' };
        }
        if (st === 'profile_locked') {
            return { restricted: true, badge: 'Profile Locked', title: 'Employee Profile Temporarily Locked', message: customMsg || 'Your employee profile is temporarily locked by the Administrator.' };
        }
        if (st === 'profile_blocked') {
            return { restricted: true, badge: 'Profile Blocked', title: 'Employee Profile Blocked', message: customMsg || 'Access to this employee profile has been blocked by the Administrator.' };
        }
        if (ac.accessExpiresAt && new Date(ac.accessExpiresAt).getTime() <= Date.now()) {
            return { restricted: true, badge: 'Access Expired', title: 'Portal Access Expired', message: customMsg || 'Your portal access window has expired. Contact HR to extend access.' };
        }
        return { restricted: false, badge: 'Active', title: '', message: '' };
    }

    function applyAccessControlsUI() {
        if (!empData) return;
        var ac = empData.accessControls || {};
        var state = getAccessState(empData);
        var hidden = Array.isArray(ac.hiddenTabs) ? ac.hiddenTabs : [];
        var topNav = document.getElementById('empTopNav');
        var cmdBtn = document.getElementById('empCmdBtn');
        var mobDock = document.getElementById('empMobileDock');
        var mobMenuBtn = document.getElementById('empMobileMenuBtn');

        if (state.restricted) {
            activeTab = 'overview';
            if (topNav) { topNav.style.display = ''; topNav.style.pointerEvents = 'none'; topNav.style.opacity = '0.45'; }
            if (cmdBtn) { cmdBtn.style.display = ''; cmdBtn.disabled = true; cmdBtn.style.pointerEvents = 'none'; cmdBtn.style.opacity = '0.45'; }
            if (mobDock) { mobDock.style.display = ''; mobDock.style.pointerEvents = 'none'; mobDock.style.opacity = '0.45'; }
            if (mobMenuBtn) { mobMenuBtn.disabled = true; }
            document.querySelectorAll('.emp-nav-btn[data-etab]').forEach(function (b) {
                b.style.display = '';
                b.disabled = true;
                b.classList.toggle('active', b.getAttribute('data-etab') === 'overview');
            });
        } else {
            if (topNav) { topNav.style.display = ''; topNav.style.pointerEvents = ''; topNav.style.opacity = ''; }
            if (cmdBtn) { cmdBtn.style.display = ''; cmdBtn.disabled = false; cmdBtn.style.pointerEvents = ''; cmdBtn.style.opacity = ''; }
            if (mobDock) { mobDock.style.display = ''; mobDock.style.pointerEvents = ''; mobDock.style.opacity = ''; }
            if (mobMenuBtn) { mobMenuBtn.disabled = false; }
            document.querySelectorAll('.emp-nav-btn[data-etab], .emp-sheet-nav[data-etab]').forEach(function (b) {
                var t = b.getAttribute('data-etab');
                var empMode = isEmployeePortalMode(empData);
                var hideForMode = false;
                if (b.closest('#empTopNav')) {
                    hideForMode = empMode ? (t === 'kyc' || t === 'bgv') : (t === 'profile' || t === 'payroll');
                } else if (b.closest('#empMobileDock')) {
                    hideForMode = empMode ? (t === 'kyc') : (t === 'profile');
                } else if (b.closest('#empMobileSheet')) {
                    hideForMode = !empMode && t === 'profile';
                }
                b.disabled = false;
                b.classList.remove('hidden');
                b.style.display = (hidden.indexOf(t) !== -1 || hideForMode) ? 'none' : '';
            });
            var topNavLabels = isEmployeePortalMode(empData)
                ? { overview: 'Workspace', profile: 'My Profile', tasks: 'My Tasks', payroll: 'Payroll', offer: 'Offer & Docs', support: 'Help Desk' }
                : { overview: 'Overview', kyc: 'KYC', bgv: 'BGV', tasks: 'Tasks', offer: 'Offer', support: 'Help Desk' };
            if (topNav) {
                topNav.querySelectorAll('.emp-nav-btn[data-etab]').forEach(function (b) {
                    var k = b.getAttribute('data-etab');
                    if (topNavLabels[k]) b.textContent = topNavLabels[k];
                });
            }
            var mobOv = mobDock ? mobDock.querySelector('.emp-nav-btn[data-etab="overview"] span:last-child') : null;
            if (mobOv) mobOv.textContent = isEmployeePortalMode(empData) ? 'Workspace' : 'Overview';
            var sheetTitle = document.getElementById('empMobileSheetTitle');
            if (sheetTitle) sheetTitle.textContent = isEmployeePortalMode(empData) ? 'Employee Workspace & Records' : 'All Onboarding Sections';
            if (hidden.indexOf(activeTab) !== -1) {
                activeTab = 'overview';
            }
        }
    }

    function getStageAccess(emp, stageKey) {
        var ac = (emp && emp.accessControls) || {};
        var stMap = emp.stageStatuses || {};
        var cur = stMap[stageKey] || { status: 'pending', locked: false, skipped: false };
        if (cur.locked) return { allowed: false, reason: 'Locked by Administrator.' };
        if (ac.bypassStageGates) return { allowed: true, reason: '' };
        if (stageKey === 's12_offer') {
            var prereqDone = stageDefs.slice(0, 11).every(function (sd) {
                var s = (stMap[sd.key] && stMap[sd.key].status) || 'pending';
                return s === 'verified' || s === 'skipped';
            });
            if (!prereqDone && emp.sequentialLock !== false) {
                return { allowed: false, reason: 'Complete Stages 01–11 to unlock Final Offer.' };
            }
            return { allowed: true, reason: '' };
        }
        if (emp.sequentialLock === false) return { allowed: true, reason: '' };
        var idx = stageDefs.findIndex(function (s) { return s.key === stageKey; });
        if (idx <= 0) return { allowed: true, reason: '' };
        for (var i = 0; i < idx; i++) {
            var prev = stMap[stageDefs[i].key] || {};
            if (prev.status !== 'verified' && prev.status !== 'skipped') {
                return { allowed: false, reason: 'Complete & verify Stage ' + stageDefs[i].num + ' (' + stageDefs[i].title + ') first.' };
            }
        }
        return { allowed: true, reason: '' };
    }

    async function loadConfig() {
        try {
            var res = await apiJson('/api/emp/config');
            if (res && res.config) empConfig = res.config;
            if (res && Array.isArray(res.stageDefs)) stageDefs = res.stageDefs;
            applyBranding();
        } catch (e) {}
    }

    function applyBranding() {
        var setTxt = function (id, v) { var el = document.getElementById(id); if (el && v) el.textContent = v; };
        setTxt('empLoginBrand', empConfig.brandName);
        setTxt('empAppBrand', empConfig.brandName);
        setTxt('empAppBadge', isEmployeePortalMode(empData) ? 'Employee Workspace' : empConfig.portalTitle);
        var bar = document.getElementById('empAnnouncementBar');
        if (bar) {
            var ac = (empData && empData.accessControls) || {};
            var hb = ac.holdBanner || {};
            var bannerText = (hb.text && hb.text.trim()) || (empConfig.announcementBanner && empConfig.announcementBanner.trim()) || '';
            if (bannerText) {
                bar.textContent = bannerText;
                bar.classList.remove('hidden', 'bg-ink', 'bg-amber-600', 'bg-red-600');
                if (hb.text && hb.text.trim() && hb.level === 'critical') bar.classList.add('bg-red-600');
                else if (hb.text && hb.text.trim() && hb.level === 'warning') bar.classList.add('bg-amber-600');
                else bar.classList.add('bg-ink');
            } else {
                bar.textContent = '';
                bar.classList.add('hidden');
            }
        }
    }

    async function refreshMe(silent) {
        if (!activeEmpId) return;
        try {
            var [meRes, cfgRes] = await Promise.all([
                apiJson('/api/emp/me/' + encodeURIComponent(activeEmpId)),
                apiJson('/api/emp/config')
            ]);
            if (cfgRes && cfgRes.config) { empConfig = cfgRes.config; applyBranding(); }
            if (cfgRes && Array.isArray(cfgRes.stageDefs)) stageDefs = cfgRes.stageDefs;
            if (meRes && meRes.employee) {
                var newSig = JSON.stringify({
                    u: meRes.employee.lastUpdated,
                    a: (meRes.alerts || []).length,
                    t: (meRes.tickets || []).map(function (x) { return x.updatedAt + ':' + (x.messages || []).length; }).join(',')
                });
                var changed = lastSyncSig && lastSyncSig !== newSig;
                lastSyncSig = newSig;
                empData = meRes.employee;
                empAlerts = meRes.alerts || [];
                empTickets = meRes.tickets || [];
                empLogs = meRes.logs || [];
                try {
                    var sess = JSON.parse(localStorage.getItem(SESSION_KEY) || '{}');
                    var flAt = empData.accessControls && empData.accessControls.forceLogoutAt;
                    if (flAt && sess.loginAt && new Date(flAt).getTime() > Number(sess.loginAt)) {
                        signOut();
                        playUiSound('error');
                        showToast('Session ended by Administrator.');
                        return;
                    }
                } catch (errS) {}
                applyBranding();
                applyAccessControlsUI();
                var hdr = document.getElementById('empHeaderName');
                if (hdr) hdr.textContent = empData.fullName + ' · ' + empData.empId;
                showNextForcedAlert();
                if (changed && silent) {
                    var activeEl = document.activeElement;
                    var isTyping = activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.tagName === 'SELECT');
                    if (!isTyping) renderActiveTab();
                    playUiSound('send');
                    showToast('Synced latest updates.');
                }
            }
        } catch (e) {}
    }

    function showNextForcedAlert() {
        var modal = document.getElementById('empForcedModal');
        if (!modal) return;
        if ((empData && getAccessState(empData).restricted) || !empAlerts.length) {
            modal.style.display = 'none';
            return;
        }
        var wasHidden = modal.style.display === 'none' || !modal.style.display;
        var a = empAlerts[0];
        document.getElementById('empForcedSender').textContent = 'Message from ' + (a.senderName || 'Reporting Manager');
        document.getElementById('empForcedTitle').textContent = a.title || 'Action Required';
        document.getElementById('empForcedMessage').textContent = a.message || '';
        document.getElementById('empForcedAnswer').value = '';
        modal.style.display = 'flex';
        if (wasHidden) playUiSound('alert');
    }

    async function saveEmployee(payload, toastMsg) {
        if (!activeEmpId) return;
        try {
            var res = await apiJson('/api/emp/me/' + encodeURIComponent(activeEmpId), {
                method: 'PUT',
                body: JSON.stringify(payload)
            });
            if (res && res.employee) empData = res.employee;
            await refreshMe(false);
            renderActiveTab();
            playUiSound('save');
            if (toastMsg) showToast(toastMsg);
        } catch (err) {
            playUiSound('error');
            showToast(err.message || 'Save failed.');
        }
    }

    function switchTab(tab) {
        if (empData && getAccessState(empData).restricted) {
            activeTab = 'overview';
            renderActiveTab();
            return;
        }
        if (activeTab !== tab) playUiSound('tab');
        activeTab = tab;
        updateCursorSectionColor(tab);
        document.querySelectorAll('.emp-nav-btn').forEach(function (b) {
            b.classList.toggle('active', b.getAttribute('data-etab') === tab);
        });
        window.scrollTo(0, 0);
        renderActiveTab();
    }

    function renderLockedGate(stageNum, stageTitle, reason) {
        return '<div id="empLockedGateCard" data-locked="true" class="anim-enter max-w-md mx-auto my-8 rounded-2xl bg-[#12141C] border border-white/[0.08] p-5 space-y-3.5 shadow-xl">' +
            '<div class="flex items-center gap-3">' +
                '<div class="w-8 h-8 rounded-xl bg-red-500/10 border border-red-500/20 flex items-center justify-center text-red-400 shrink-0">' +
                    '<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/></svg>' +
                '</div>' +
                '<div class="min-w-0 flex-1">' +
                    '<h2 class="text-[14px] font-semibold tracking-[-0.015em] text-white truncate">' + escapeHtml(stageTitle) + '</h2>' +
                '</div>' +
            '</div>' +
            '<p class="text-[12px] text-[#94A3B8] leading-relaxed border-t border-white/[0.07] pt-3">' + escapeHtml(reason) + '</p>' +
            '<div class="flex justify-end pt-0.5"><button type="button" data-jump-tab="overview" class="emp-jump-btn px-3.5 py-1.5 rounded-full brand-grad text-[11px] font-semibold cursor-pointer">Overview &rarr;</button></div>' +
        '</div>';
    }

    function renderActiveTab() {
        var el = document.getElementById('empMainContent');
        if (!el || !empData) return;
        if (_lockedSoundTimer) { clearTimeout(_lockedSoundTimer); _lockedSoundTimer = null; }
        applyAccessControlsUI();

        var accessState = getAccessState(empData);
        if (accessState.restricted) {
            el.innerHTML =
                '<div id="empLockedGateCard" data-locked="true" class="anim-enter max-w-md mx-auto my-10 rounded-2xl bg-[#12141C] border border-white/[0.08] p-5 sm:p-6 space-y-3.5 shadow-xl">' +
                    '<div class="flex items-center justify-between gap-3">' +
                        '<div class="flex items-center gap-2.5 min-w-0">' +
                            '<span class="w-8 h-8 rounded-xl bg-red-500/10 border border-red-500/20 flex items-center justify-center text-red-400 shrink-0">' +
                                '<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/></svg>' +
                            '</span>' +
                            '<h1 class="text-[15px] font-semibold tracking-[-0.015em] text-white truncate">' + escapeHtml(accessState.title) + '</h1>' +
                        '</div>' +
                        '<span class="px-2.5 py-0.5 rounded-full bg-white/[0.06] border border-white/[0.09] text-[10px] font-medium text-[#CBD5E1] shrink-0">' + escapeHtml(accessState.badge) + '</span>' +
                    '</div>' +
                    '<p class="text-[13px] text-[#94A3B8] leading-relaxed border-t border-white/[0.07] pt-3">' + escapeHtml(accessState.message) + '</p>' +
                '</div>';
            _lockedSoundTimer = setTimeout(function () { playUiSound('aww'); }, 950);
            return;
        }

        if (activeTab === 'overview') renderOverview(el);
        else if (activeTab === 'profile') renderProfileTab(el);
        else if (activeTab === 'kyc') renderKycTab(el);
        else if (activeTab === 'bgv') renderBgvTab(el);
        else if (activeTab === 'payroll') renderPayrollTab(el);
        else if (activeTab === 'compliance') renderComplianceTab(el);
        else if (activeTab === 'it') renderItTab(el);
        else if (activeTab === 'tasks') renderTasksTab(el);
        else if (activeTab === 'orientation') renderOrientationTab(el);
        else if (activeTab === 'offer') renderOfferTab(el);
        else if (activeTab === 'support') renderSupportTab(el);

        var ac = empData.accessControls || {};
        if (ac.readOnlyMode) {
            var roBar = document.createElement('div');
            roBar.className = 'mb-4 px-4 py-2.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-xs font-semibold text-amber-300 flex items-center justify-between gap-2';
            roBar.innerHTML = '<span>Read-Only Mode Active — Profile edits and submissions are temporarily frozen by Admin.</span>';
            el.prepend(roBar);
            el.querySelectorAll('input, textarea, select').forEach(function (inp) { inp.disabled = true; });
            el.querySelectorAll('button').forEach(function (btn) {
                var keep = btn.classList.contains('emp-jump-btn') || btn.classList.contains('kyc-sub-btn') || btn.classList.contains('bgv-sub-btn') || btn.classList.contains('comp-sub-btn') || btn.classList.contains('it-sub-btn');
                if (!keep) { btn.disabled = true; btn.classList.add('opacity-50'); }
            });
        }

        el.querySelectorAll('.emp-jump-btn').forEach(function (b) {
            b.addEventListener('click', function () { switchTab(b.getAttribute('data-jump-tab')); });
        });

        var lockedCard = el.querySelector('#empLockedGateCard');
        var kycLocked = activeTab === 'kyc' && !normalizeUrl(empData.kycLink);
        if (lockedCard || kycLocked) {
            _lockedSoundTimer = setTimeout(function () { playUiSound('aww'); }, 950);
        }
        var nudgeBtn = el.querySelector('#empLockedNudgeBtn');
        if (nudgeBtn && lockedCard) {
            nudgeBtn.addEventListener('click', function () {
                lockedCard.classList.remove('shake-error');
                void lockedCard.offsetWidth;
                lockedCard.classList.add('shake-error');
                playUiSound('aww');
                showToast(nudgeBtn.getAttribute('data-reason') || 'Complete previous stages to unlock.');
            });
        }
    }

    /* ---------------- TAB 1: OVERVIEW ---------------- */
    function renderOverview(el) {
        var e = empData;
        if (isEmployeePortalMode(e)) {
            renderEmployeeWorkspace(el);
            return;
        }
        var stats = computeComplianceStats(e);
        var r = 30, circ = 2 * Math.PI * r, off = circ * (1 - stats.pct / 100);
        var stMap = e.stageStatuses || {};
        var stageTabMap = {
            s1_kyc: 'kyc', s2_bgv: 'bgv', s3_refs: 'bgv', s4_payroll: 'payroll',
            s5_legal: 'compliance', s6_quiz: 'compliance', s7_hardware: 'it', s8_infosec: 'it',
            s9_tasks: 'tasks', s10_orientation: 'orientation', s11_clearance: 'overview', s12_offer: 'offer'
        };

        var initials = String(e.fullName || 'EM').trim().split(/\s+/).slice(0, 2).map(function (w) { return w.charAt(0).toUpperCase(); }).join('') || 'EM';
        var kycObj = e.kycData || {};
        var extKycSt = kycObj.externalKycStatus || (e.kycSubmitted ? 'submitted' : 'pending');
        var manKycSt = kycObj.manualKycStatus || 'pending';
        var examCount = Array.isArray((e.bgvData || {}).examDates) ? e.bgvData.examDates.length : 0;

        var nextBanner = stats.firstPending
            ? '<div class="lg:col-span-7 e-card e-card-interactive p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4" style="background: linear-gradient(135deg, var(--brand-soft) 0%, var(--bg-surface) 70%);">' +
                  '<div class="space-y-1">' +
                      '<span class="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--brand)]">Up Next &middot; Stage ' + stats.firstPending.num + '</span>' +
                      '<div class="text-base font-bold text-ink tracking-[-0.01em]">' + escapeHtml(stats.firstPending.title) + '</div>' +
                      '<p class="text-xs text-muted">Complete this milestone to keep your Day-1 readiness on track.</p>' +
                  '</div>' +
                  '<button type="button" data-jump-tab="' + (stageTabMap[stats.firstPending.key] || 'overview') + '" class="emp-jump-btn px-5 py-2.5 rounded-full brand-grad text-xs font-semibold cursor-pointer shrink-0">Proceed &rarr;</button>' +
              '</div>'
            : '<div class="lg:col-span-7 e-card p-5 flex items-center justify-between gap-4">' +
                  '<div><div class="text-[10px] font-bold uppercase tracking-wider text-emerald-600">All Milestones Complete</div><div class="text-base font-bold text-ink mt-0.5">You are ready for Day 1</div></div>' +
                  '<button type="button" data-jump-tab="offer" class="emp-jump-btn px-5 py-2.5 rounded-full brand-grad text-xs font-semibold cursor-pointer shrink-0">View Offer &rarr;</button>' +
              '</div>';

        var pipelineHtml = stageDefs.map(function (sd) {
            var sObj = stMap[sd.key] || { status: 'pending' };
            var st = sObj.status || 'pending';
            var isDone = st === 'verified' || st === 'completed' || st === 'approved';
            var isSub = st === 'submitted' || st === 'in_review';
            var numCls = isDone
                ? 'bg-emerald-500/15 text-emerald-600 border-emerald-500/30'
                : (isSub ? 'bg-amber-500/15 text-amber-600 border-amber-500/30' : 'bg-canvas text-muted border-line');
            return '<button type="button" data-jump-tab="' + (stageTabMap[sd.key] || 'overview') + '" class="emp-jump-btn group text-left p-3.5 rounded-2xl border border-line bg-canvas/55 hover:bg-surface hover:border-[var(--brand)]/40 hover:shadow-sm transition-all cursor-pointer flex items-center gap-3">' +
                '<span class="w-8 h-8 rounded-full border flex items-center justify-center text-[11px] font-bold tabular-nums shrink-0 ' + numCls + '">' + (isDone ? '✓' : sd.num) + '</span>' +
                '<div class="min-w-0 flex-1">' +
                    '<div class="text-xs font-semibold text-ink truncate group-hover:text-[var(--brand)] transition-colors">' + escapeHtml(sd.title) + '</div>' +
                    '<div class="flex items-center gap-1.5 mt-1">' +
                        '<span class="text-[10px] font-semibold px-2 py-0.5 rounded-full border ' + getStageBadgeClass(st) + '">' + escapeHtml(st) + '</span>' +
                        (sObj.adminNote ? '<span class="text-[10px] text-amber-600 truncate">' + escapeHtml(sObj.adminNote) + '</span>' : '') +
                    '</div>' +
                '</div>' +
            '</button>';
        }).join('');

        var prov = e.itProvisioning || {};
        var provItems = [
            { k: 'officialEmail', label: 'Official Email' },
            { k: 'githubOrg', label: 'GitHub Org Invite' },
            { k: 'projectRepo', label: 'Project Repo Access' },
            { k: 'erpTool', label: 'ERP / Task Tool' },
            { k: 'digitalId', label: 'Digital Employee ID' }
        ];
        var def = e.deferralRequest || {};

        el.innerHTML =
            '<div class="space-y-5 anim-enter">' +
                '<!-- Modern Executive Hero Banner -->' +
                '<div class="rounded-[24px] p-6 sm:p-7 text-white shadow-lg flex flex-col lg:flex-row lg:items-center justify-between gap-6" style="background: linear-gradient(135deg, #111629 0%, #1E2542 55%, #2B335A 100%);">' +
                    '<div class="flex items-start sm:items-center gap-4 min-w-0">' +
                        '<div class="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-white/12 border border-white/20 flex items-center justify-center text-base sm:text-lg font-bold tracking-tight shrink-0">' + escapeHtml(initials) + '</div>' +
                        '<div class="space-y-1.5 min-w-0">' +
                            '<div class="flex flex-wrap items-center gap-2">' +
                                '<span class="px-2.5 py-0.5 rounded-full bg-white/12 border border-white/15 text-[10px] font-semibold tracking-wide tabular-nums">' + escapeHtml(e.empId) + '</span>' +
                                '<span class="px-2.5 py-0.5 rounded-full bg-white/10 text-[10px] font-medium text-white/85">' + escapeHtml(e.role) + '</span>' +
                                '<span class="px-2.5 py-0.5 rounded-full text-[10px] font-semibold ' + (stats.day1Cleared ? 'bg-emerald-400/20 text-emerald-200 border border-emerald-400/30' : 'bg-amber-400/20 text-amber-200 border border-amber-400/30') + '">' + (stats.day1Cleared ? 'Day-1 Cleared' : stats.pendingCount + ' Pending for Day 1') + '</span>' +
                            '</div>' +
                            '<h1 class="text-xl sm:text-2xl font-bold tracking-[-0.02em] truncate">' + escapeHtml(e.fullName) + '</h1>' +
                            '<div class="text-xs text-white/75">Joining <strong class="text-white">' + escapeHtml(e.joiningDate) + '</strong> &middot; Manager: <strong class="text-white">' + escapeHtml(e.reportingManager || 'Assigned') + '</strong></div>' +
                        '</div>' +
                    '</div>' +
                    '<div class="flex items-center gap-3.5 px-4 py-3 rounded-2xl bg-white/10 border border-white/15 backdrop-blur-md shrink-0 self-start lg:self-auto">' +
                        '<svg class="w-14 h-14 shrink-0" viewBox="0 0 72 72">' +
                            '<circle cx="36" cy="36" r="' + r + '" fill="none" stroke="rgba(255,255,255,0.18)" stroke-width="6"></circle>' +
                            '<circle cx="36" cy="36" r="' + r + '" fill="none" stroke="#818CF8" stroke-width="6" stroke-linecap="round" stroke-dasharray="' + circ.toFixed(2) + '" stroke-dashoffset="' + off.toFixed(2) + '" class="gpa-ring-circle"></circle>' +
                            '<text x="36" y="40" text-anchor="middle" fill="#FFFFFF" font-size="13" font-weight="700">' + stats.pct + '%</text>' +
                        '</svg>' +
                        '<div>' +
                            '<div class="text-[10px] uppercase tracking-wider text-white/70 font-semibold">Journey Progress</div>' +
                            '<div class="text-sm font-bold text-white tabular-nums">' + stats.done + ' of ' + stats.total + ' Done</div>' +
                        '</div>' +
                    '</div>' +
                '</div>' +

                (e.adminRemarks ? '<div class="e-card p-4 flex items-start gap-3 text-xs text-ink" style="background: rgba(245, 158, 11, 0.08); border-color: rgba(245, 158, 11, 0.25);"><span class="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-700 font-bold text-[10px] shrink-0">Note</span><div>' + escapeHtml(e.adminRemarks) + '</div></div>' : '') +

                renderJoiningCountdownCard(e.joiningDate) +

                '<!-- Spotlight + Dual KYC Bento Row -->' +
                '<div class="grid grid-cols-1 lg:grid-cols-12 gap-4">' +
                    nextBanner +
                    '<div class="lg:col-span-5 e-card p-5 flex flex-col justify-between gap-3">' +
                        '<div class="flex items-center justify-between">' +
                            '<span class="text-xs font-bold text-ink">Stage 01 &middot; Dual KYC</span>' +
                            '<button type="button" data-jump-tab="kyc" class="emp-jump-btn text-xs font-semibold text-[var(--brand)] hover:underline cursor-pointer">Open KYC &rarr;</button>' +
                        '</div>' +
                        '<div class="grid grid-cols-2 gap-2.5">' +
                            '<div class="p-3 rounded-2xl bg-canvas border border-line"><div class="text-[10px] text-muted font-medium">Step 1 &middot; External</div><div class="mt-1"><span class="inline-block text-[10px] font-semibold px-2 py-0.5 rounded-full border ' + getStageBadgeClass(extKycSt) + '">' + escapeHtml(extKycSt) + '</span></div></div>' +
                            '<div class="p-3 rounded-2xl bg-canvas border border-line"><div class="text-[10px] text-muted font-medium">Step 2 &middot; Manual</div><div class="mt-1"><span class="inline-block text-[10px] font-semibold px-2 py-0.5 rounded-full border ' + getStageBadgeClass(manKycSt) + '">' + escapeHtml(manKycSt) + '</span></div></div>' +
                        '</div>' +
                    '</div>' +
                '</div>' +

                '<!-- Unified 12-Stage Milestone Bento -->' +
                '<div class="e-card p-5 sm:p-6 space-y-4">' +
                    '<div class="flex items-center justify-between gap-2">' +
                        '<div><h2 class="text-sm font-bold text-ink">Pre-Joining Milestones</h2><p class="text-xs text-muted">Click any stage to review or submit details.</p></div>' +
                        '<span class="text-xs font-semibold text-muted tabular-nums">' + stats.done + '/' + stats.total + ' Completed</span>' +
                    '</div>' +
                    '<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">' + pipelineHtml + '</div>' +
                '</div>' +

                '<!-- Asymmetric Bento Workspace Grid -->' +
                '<div class="grid grid-cols-1 lg:grid-cols-12 gap-4">' +
                    '<div class="lg:col-span-7 space-y-4">' +
                        '<div class="e-card p-5 space-y-3.5">' +
                            '<div class="flex items-center justify-between"><h2 class="text-sm font-bold text-ink">IT Access &amp; Provisioning</h2><span class="text-[11px] text-muted">Live Status</span></div>' +
                            '<div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">' +
                                provItems.map(function (it) {
                                    var val = prov[it.k] || 'pending';
                                    return '<div class="flex items-center justify-between text-xs p-3 rounded-2xl bg-canvas border border-line"><span class="text-ink font-medium">' + it.label + '</span><span class="text-[10px] font-semibold px-2 py-0.5 rounded-full border ' + getStageBadgeClass(val) + '">' + escapeHtml(val) + '</span></div>';
                                }).join('') +
                            '</div>' +
                        '</div>' +

                        '<div class="e-card p-5 space-y-3">' +
                            '<div class="flex items-center justify-between"><h2 class="text-sm font-bold text-ink">Recent Activity</h2><span class="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-canvas border border-line text-muted">Live</span></div>' +
                            (empLogs.length
                                ? '<div class="divide-y divide-line">' + empLogs.slice(0, 5).map(function (lg) {
                                    var dt = lg.createdAt ? new Date(lg.createdAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
                                    return '<div class="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-xs"><div class="flex items-center gap-2.5 min-w-0"><span class="w-2 h-2 rounded-full bg-[var(--brand)] shrink-0"></span><div class="min-w-0 truncate"><span class="font-semibold text-ink">' + escapeHtml(lg.action) + '</span>' + (lg.detail ? ' <span class="text-muted">— ' + escapeHtml(lg.detail) + '</span>' : '') + '</div></div><span class="text-[10px] text-muted shrink-0 tabular-nums">' + escapeHtml(dt) + '</span></div>';
                                  }).join('') + '</div>'
                                : '<div class="text-xs text-muted py-2">No recent activity yet.</div>') +
                        '</div>' +
                    '</div>' +

                    '<div class="lg:col-span-5 space-y-4">' +
                        renderJoiningCountdownCard(e.joiningDate) +

                        '<div class="e-card p-5 space-y-3">' +
                            '<h2 class="text-sm font-bold text-ink">Support &amp; Contacts</h2>' +
                            '<div class="space-y-2 text-xs">' +
                                '<div class="flex items-center justify-between p-3 rounded-2xl bg-canvas border border-line"><span class="text-muted">Reporting Manager</span><strong class="text-ink">' + escapeHtml(e.reportingManager || 'Engineering Lead') + '</strong></div>' +
                                '<div class="flex items-center justify-between p-3 rounded-2xl bg-canvas border border-line"><span class="text-muted">HR Coordinator</span><strong class="text-ink">' + escapeHtml(e.hrCoordinator || 'Vforever People Desk') + '</strong></div>' +
                                '<div class="flex items-center justify-between p-3 rounded-2xl bg-canvas border border-line"><span class="text-muted">IT Operations</span><strong class="text-ink">' + escapeHtml(e.itLead || 'Vforever IT Operations') + '</strong></div>' +
                            '</div>' +
                        '</div>' +

                        '<div class="e-card p-5 flex items-center justify-between gap-4">' +
                            '<div><div class="text-xs font-semibold text-muted">Pre-Sem Exam Schedule</div><div class="text-xl font-bold tabular-nums text-ink mt-0.5">' + examCount + ' Declared</div></div>' +
                            '<button type="button" data-jump-tab="bgv" class="emp-jump-btn px-4 py-2 rounded-full bg-canvas hover:bg-surface hover:border-[var(--brand)]/40 border border-line text-xs font-semibold text-ink cursor-pointer shrink-0">Manage &rarr;</button>' +
                        '</div>' +

                        '<div class="e-card p-5 space-y-3">' +
                            '<div class="flex items-center justify-between"><h2 class="text-sm font-bold text-ink">Joining Date Extension</h2>' +
                            (def.status && def.status !== 'none' ? '<span class="text-[10px] font-semibold px-2 py-0.5 rounded-full border ' + getStageBadgeClass(def.status === 'approved' ? 'verified' : (def.status === 'rejected' ? 'rejected' : 'submitted')) + '">' + escapeHtml(def.status) + '</span>' : '') +
                            '</div>' +
                            '<input id="defDateInp" type="date" value="' + escapeHtml(def.requestedDate || e.joiningDate) + '" class="w-full bg-canvas border border-line rounded-xl px-3 py-2 text-xs outline-none" />' +
                            '<textarea id="defReasonInp" rows="2" placeholder="Reason for joining date change (e.g. university exam)..." class="w-full bg-canvas border border-line rounded-xl p-2.5 text-xs outline-none">' + escapeHtml(def.reason || '') + '</textarea>' +
                            (def.adminNote ? '<div class="text-[11px] text-muted">Admin Note: <strong class="text-ink">' + escapeHtml(def.adminNote) + '</strong></div>' : '') +
                            '<button type="button" id="submitDefBtn" class="w-full py-2.5 rounded-full brand-grad text-xs font-semibold cursor-pointer">Request Date Change</button>' +
                        '</div>' +
                    '</div>' +
                '</div>' +
            '</div>';

        document.getElementById('submitDefBtn').addEventListener('click', async function () {
            var requestedDate = document.getElementById('defDateInp').value;
            var reason = document.getElementById('defReasonInp').value.trim();
            if (!requestedDate || !reason) return showToast('Enter proposed date and reason.');
            try {
                await apiJson('/api/emp/deferral/' + encodeURIComponent(activeEmpId), {
                    method: 'POST',
                    body: JSON.stringify({ requestedDate: requestedDate, reason: reason })
                });
                await refreshMe(false);
                renderActiveTab();
                playUiSound('send');
                showToast('Joining date request submitted.');
            } catch (err) { showToast(err.message || 'Failed.'); }
        });
        ensureCountdownTimer();
    }

    /* ---------------- MNC ENTERPRISE WORKSPACE & ERP (POST-ONBOARDING) ---------------- */
    function renderEmployeeWorkspace(el) {
        var e = empData;
        var initials = String(e.fullName || 'EM').trim().split(/\s+/).slice(0, 2).map(function (w) { return w.charAt(0).toUpperCase(); }).join('') || 'EM';
        var prov = e.itProvisioning || {};
        var provItems = [
            { k: 'officialEmail', label: 'Official Email' },
            { k: 'githubOrg', label: 'GitHub Org Invite' },
            { k: 'projectRepo', label: 'Project Repo Access' },
            { k: 'erpTool', label: 'ERP / Task Tool' },
            { k: 'digitalId', label: 'Digital Employee ID' }
        ];
        var tasks = Array.isArray(e.tasksData) ? e.tasksData : [];
        var tasksDone = tasks.filter(function (t) { return t.status === 'verified' || t.status === 'completed'; }).length;
        var off = e.offerData || {};
        var orient = e.orientationData || {};
        var stMap = e.stageStatuses || {};
        var stageTabMap = {
            s1_kyc: 'kyc', s2_bgv: 'bgv', s3_refs: 'bgv', s4_payroll: 'payroll',
            s5_legal: 'compliance', s6_quiz: 'compliance', s7_hardware: 'it', s8_infosec: 'it',
            s9_tasks: 'tasks', s10_orientation: 'orientation', s11_clearance: 'overview', s12_offer: 'offer'
        };

        var erp = e.erpData || {};
        var proj = erp.project || {};
        var crossTeam = Array.isArray(erp.crossTeam) ? erp.crossTeam : [];
        var kpis = Array.isArray(erp.kpis) ? erp.kpis : [];
        var assets = Array.isArray(erp.assets) ? erp.assets : [];
        var attendance = Array.isArray(erp.attendance) ? erp.attendance : [];
        var leaves = Array.isArray(erp.leaves) ? erp.leaves : [];
        var timesheets = Array.isArray(erp.timesheets) ? erp.timesheets : [];
        var leaveBal = erp.leaveBalance || {};
        var shiftTiming = erp.shiftTiming || 'Configured by Admin';
        var todayIso = new Date().toISOString().slice(0, 10);
        var todayRec = attendance.find(function (a) { return a.date === todayIso; });
        var pay = e.payrollData || {};
        var maskAcc = pay.accountNumber ? ('•••• ' + String(pay.accountNumber).slice(-4)) : 'Not Set';

        el.innerHTML =
            '<div class="space-y-5 anim-enter">' +
                '<!-- 1. MNC Executive Workspace Header -->' +
                '<div class="e-card p-6 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-6">' +
                    '<div class="flex items-start sm:items-center gap-4 min-w-0">' +
                        '<div class="w-14 h-14 rounded-2xl bg-[#111827] text-white flex items-center justify-center text-lg font-bold tracking-tight shrink-0">' + escapeHtml(initials) + '</div>' +
                        '<div class="space-y-1.5 min-w-0">' +
                            '<div class="flex flex-wrap items-center gap-2">' +
                                '<span class="px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-[10px] font-semibold text-emerald-700">&#9679; Active Employee</span>' +
                                '<span class="px-2.5 py-0.5 rounded-full bg-canvas border border-line text-[10px] font-mono font-semibold text-ink tabular-nums">' + escapeHtml(e.empId) + '</span>' +
                                '<span class="px-2.5 py-0.5 rounded-full bg-canvas border border-line text-[10px] font-medium text-muted">' + escapeHtml(e.department || 'Engineering') + ' &middot; ' + escapeHtml(e.workMode || 'Remote') + '</span>' +
                            '</div>' +
                            '<h1 class="text-xl sm:text-2xl font-bold tracking-[-0.02em] text-ink truncate">' + escapeHtml(e.fullName) + '</h1>' +
                            '<div class="text-xs text-muted">' + escapeHtml(e.role) + ' &middot; Shift: <strong class="text-ink">' + escapeHtml(shiftTiming) + '</strong> &middot; Manager: <strong class="text-ink">' + escapeHtml(e.reportingManager || 'Not Assigned') + '</strong></div>' +
                        '</div>' +
                    '</div>' +
                    '<div class="flex flex-wrap items-center gap-2.5 shrink-0">' +
                        (!todayRec
                            ? '<button type="button" id="erpPunchInBtn" class="px-4 py-2.5 rounded-full brand-grad text-xs font-semibold cursor-pointer">Clock In Today</button>'
                            : (!todayRec.clockOut
                                ? '<button type="button" id="erpPunchOutBtn" class="px-4 py-2.5 rounded-full bg-amber-600 text-white hover:bg-amber-700 text-xs font-semibold cursor-pointer">Clock Out (' + escapeHtml(todayRec.clockIn) + ')</button>'
                                : '<span class="px-3.5 py-2 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-xs font-semibold text-emerald-700">Shift Logged (' + escapeHtml(todayRec.clockIn) + ' – ' + escapeHtml(todayRec.clockOut) + ')</span>')) +
                        '<button type="button" data-jump-tab="profile" class="emp-jump-btn px-4 py-2.5 rounded-full bg-canvas hover:bg-[#E5E7EB] border border-line text-xs font-semibold text-ink cursor-pointer">Digital ID &rarr;</button>' +
                    '</div>' +
                '</div>' +

                (e.adminRemarks ? '<div class="e-card p-4 flex items-start gap-3 text-xs text-ink border-amber-500/30 bg-amber-500/5"><span class="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 font-bold text-[10px] shrink-0">HR Notice</span><div>' + escapeHtml(e.adminRemarks) + '</div></div>' : '') +

                '<!-- 2. Enterprise Quick Navigation Strip -->' +
                '<div class="grid grid-cols-2 sm:grid-cols-4 gap-3">' +
                    [
                        { tab: 'profile', title: 'My Profile & ID', sub: 'Digital Badge & Bio' },
                        { tab: 'tasks', title: 'Assigned Tasks', sub: tasksDone + '/' + tasks.length + ' Verified' },
                        { tab: 'payroll', title: 'Payroll & Tax', sub: maskAcc },
                        { tab: 'support', title: 'HR & IT Help Desk', sub: empTickets.length + ' Ticket(s)' }
                    ].map(function (c) {
                        return '<button type="button" data-jump-tab="' + c.tab + '" class="emp-jump-btn e-card e-card-interactive p-4 text-left cursor-pointer">' +
                            '<div class="text-xs font-bold text-ink">' + c.title + '</div>' +
                            '<div class="text-[11px] text-muted mt-1">' + escapeHtml(c.sub) + '</div>' +
                        '</button>';
                    }).join('') +
                '</div>' +

                '<!-- 3. Assigned Project & Sprint Execution + Joining Countdown -->' +
                '<div class="grid grid-cols-1 lg:grid-cols-12 gap-4">' +
                    '<div class="lg:col-span-8 e-card p-5 sm:p-6 space-y-4">' +
                        '<div class="flex flex-wrap items-center justify-between gap-2">' +
                            '<div><div class="text-[10px] font-bold uppercase tracking-wider text-muted">Active Assignment</div><h2 class="text-base font-bold text-ink mt-0.5">' + escapeHtml(proj.name || 'No Project Assigned Yet') + '</h2></div>' +
                            (proj.status ? '<span class="px-2.5 py-0.5 rounded-full border text-[10px] font-semibold ' + getStageBadgeClass(proj.status === 'Active' || proj.status === 'Production' ? 'verified' : 'submitted') + '">' + escapeHtml(proj.status) + '</span>' : '<span class="px-2.5 py-0.5 rounded-full bg-canvas border border-line text-[10px] font-medium text-muted">Awaiting Admin Assignment</span>') +
                        '</div>' +
                        (proj.name
                            ? '<div class="space-y-3">' +
                                (proj.brief ? '<p class="text-xs text-muted leading-relaxed">' + escapeHtml(proj.brief) + '</p>' : '') +
                                '<div class="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">' +
                                    '<div class="p-3 rounded-xl bg-canvas border border-line"><div class="text-[10px] text-muted">Current Sprint / Milestone</div><div class="font-semibold text-ink mt-0.5">' + escapeHtml(proj.sprint || 'Not Set') + '</div></div>' +
                                    '<div class="p-3 rounded-xl bg-canvas border border-line"><div class="text-[10px] text-muted">Target Deadline</div><div class="font-semibold text-ink tabular-nums mt-0.5">' + escapeHtml(proj.deadline || 'TBD') + '</div></div>' +
                                    '<div class="p-3 rounded-xl bg-canvas border border-line"><div class="text-[10px] text-muted">Project Lead</div><div class="font-semibold text-ink mt-0.5">' + escapeHtml(proj.lead || e.reportingManager || 'Assigned') + '</div></div>' +
                                '</div>' +
                                '<div class="flex flex-wrap gap-2 pt-1">' +
                                    (normalizeUrl(proj.repoUrl) ? '<a href="' + escapeHtml(normalizeUrl(proj.repoUrl)) + '" target="_blank" rel="noopener noreferrer" class="px-3.5 py-1.5 rounded-full bg-canvas hover:bg-[#E5E7EB] border border-line text-xs font-semibold text-ink">Project Repository &rarr;</a>' : '') +
                                    (normalizeUrl(proj.docsUrl) ? '<a href="' + escapeHtml(normalizeUrl(proj.docsUrl)) + '" target="_blank" rel="noopener noreferrer" class="px-3.5 py-1.5 rounded-full bg-canvas hover:bg-[#E5E7EB] border border-line text-xs font-semibold text-ink">Architecture / Docs &rarr;</a>' : '') +
                                '</div>' +
                              '</div>'
                            : '<div class="p-4 rounded-xl bg-canvas border border-line text-xs text-muted">Your assigned project, sprint milestone, repository, and documentation links will appear here once configured by your Reporting Manager / Admin.</div>') +
                    '</div>' +
                    '<div class="lg:col-span-4 space-y-4">' +
                        renderJoiningCountdownCard(e.joiningDate) +
                    '</div>' +
                '</div>' +

                '<!-- 4. Cross-Team Squad & KPIs / OKRs -->' +
                '<div class="grid grid-cols-1 lg:grid-cols-12 gap-4">' +
                    '<div class="lg:col-span-6 e-card p-5 space-y-3">' +
                        '<div class="flex items-center justify-between"><h2 class="text-sm font-bold text-ink">Cross-Team Squad &amp; Collaboration</h2><span class="text-[11px] text-muted">' + crossTeam.length + ' Member(s)</span></div>' +
                        (crossTeam.length
                            ? '<div class="space-y-2">' + crossTeam.map(function (m) {
                                return '<div class="flex items-center justify-between gap-2 p-3 rounded-xl bg-canvas border border-line text-xs">' +
                                    '<div><div class="font-semibold text-ink">' + escapeHtml(m.name) + '</div><div class="text-[11px] text-muted">' + escapeHtml(m.role || '') + (m.department ? ' &middot; ' + escapeHtml(m.department) : '') + '</div></div>' +
                                    (m.contact ? '<span class="text-[11px] font-mono text-muted">' + escapeHtml(m.contact) + '</span>' : '') +
                                '</div>';
                              }).join('') + '</div>'
                            : '<div class="p-3.5 rounded-xl bg-canvas border border-line text-xs text-muted">No cross-team squad members assigned yet.</div>') +
                    '</div>' +
                    '<div class="lg:col-span-6 e-card p-5 space-y-3">' +
                        '<div class="flex items-center justify-between"><h2 class="text-sm font-bold text-ink">KPIs &amp; Performance Objectives</h2><span class="text-[11px] text-muted">' + kpis.length + ' Target(s)</span></div>' +
                        (kpis.length
                            ? '<div class="space-y-2">' + kpis.map(function (k) {
                                return '<div class="flex items-center justify-between gap-2 p-3 rounded-xl bg-canvas border border-line text-xs">' +
                                    '<div><div class="font-semibold text-ink">' + escapeHtml(k.metric) + '</div><div class="text-[11px] text-muted">Target: ' + escapeHtml(k.target || '--') + '</div></div>' +
                                    '<span class="text-[10px] font-semibold px-2 py-0.5 rounded-full border ' + getStageBadgeClass(k.status === 'On Track' || k.status === 'Achieved' ? 'verified' : 'submitted') + '">' + escapeHtml(k.status || 'Active') + '</span>' +
                                '</div>';
                              }).join('') + '</div>'
                            : '<div class="p-3.5 rounded-xl bg-canvas border border-line text-xs text-muted">No KPIs or OKRs assigned yet by Admin.</div>') +
                    '</div>' +
                '</div>' +

                '<!-- 5. ERP Attendance, Leave Management & Daily Standup -->' +
                '<div class="grid grid-cols-1 lg:grid-cols-12 gap-4">' +
                    '<div class="lg:col-span-5 e-card p-5 space-y-3.5">' +
                        '<div class="flex items-center justify-between"><h2 class="text-sm font-bold text-ink">Attendance Log</h2><span class="text-[11px] font-mono text-muted">' + escapeHtml(todayIso) + '</span></div>' +
                        (attendance.length
                            ? '<div class="divide-y divide-line max-h-56 overflow-y-auto">' + attendance.slice(0, 8).map(function (a) {
                                return '<div class="py-2 flex items-center justify-between text-xs"><span class="font-mono text-ink">' + escapeHtml(a.date) + '</span><span class="text-muted">' + escapeHtml(a.clockIn || '--') + ' &rarr; ' + escapeHtml(a.clockOut || 'Active') + '</span><span class="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 border border-emerald-500/30">' + escapeHtml(a.status || 'Present') + '</span></div>';
                              }).join('') + '</div>'
                            : '<div class="p-3.5 rounded-xl bg-canvas border border-line text-xs text-muted">No attendance punches recorded yet. Use Clock In Today above.</div>') +
                    '</div>' +

                    '<div class="lg:col-span-7 e-card p-5 space-y-3.5">' +
                        '<div class="flex flex-wrap items-center justify-between gap-2">' +
                            '<h2 class="text-sm font-bold text-ink">Leave &amp; Time-Off Management</h2>' +
                            '<div class="flex gap-2 text-[10px] font-semibold">' +
                                '<span class="px-2 py-0.5 rounded-full bg-canvas border border-line text-ink">CL: ' + escapeHtml(leaveBal.casual != null ? leaveBal.casual : '--') + '</span>' +
                                '<span class="px-2 py-0.5 rounded-full bg-canvas border border-line text-ink">SL: ' + escapeHtml(leaveBal.sick != null ? leaveBal.sick : '--') + '</span>' +
                                '<span class="px-2 py-0.5 rounded-full bg-canvas border border-line text-ink">EL: ' + escapeHtml(leaveBal.earned != null ? leaveBal.earned : '--') + '</span>' +
                            '</div>' +
                        '</div>' +
                        '<div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">' +
                            '<select id="erpLeaveType" class="border border-line rounded-lg px-3 py-2 outline-none"><option value="Casual Leave">Casual Leave</option><option value="Sick Leave">Sick Leave</option><option value="Earned Leave">Earned Leave</option><option value="Half Day / WFH">Half Day / WFH</option></select>' +
                            '<input id="erpLeaveFrom" type="date" value="' + escapeHtml(todayIso) + '" class="border border-line rounded-lg px-3 py-2 outline-none" />' +
                            '<input id="erpLeaveTo" type="date" value="' + escapeHtml(todayIso) + '" class="border border-line rounded-lg px-3 py-2 outline-none" />' +
                        '</div>' +
                        '<div class="flex gap-2">' +
                            '<input id="erpLeaveReason" type="text" placeholder="Reason for leave / time-off..." class="flex-1 border border-line rounded-lg px-3 py-2 text-xs outline-none" />' +
                            '<button type="button" id="erpApplyLeaveBtn" class="px-4 py-2 rounded-full brand-grad text-xs font-semibold cursor-pointer shrink-0">Apply Leave</button>' +
                        '</div>' +
                        (leaves.length
                            ? '<div class="divide-y divide-line max-h-40 overflow-y-auto">' + leaves.slice(0, 6).map(function (lv) {
                                return '<div class="py-2 flex items-center justify-between gap-2 text-xs"><div><strong class="text-ink">' + escapeHtml(lv.type) + '</strong> <span class="text-muted">(' + escapeHtml(lv.fromDate) + ' to ' + escapeHtml(lv.toDate) + ')</span><div class="text-[11px] text-muted">' + escapeHtml(lv.reason) + '</div></div><span class="text-[10px] font-semibold px-2 py-0.5 rounded-full border ' + getStageBadgeClass(lv.status || 'submitted') + '">' + escapeHtml(lv.status || 'pending') + '</span></div>';
                              }).join('') + '</div>'
                            : '<div class="text-xs text-muted">No leave requests submitted.</div>') +
                    '</div>' +
                '</div>' +

                '<!-- 6. Daily Standup / Timesheet + IT Provisioning & Assets -->' +
                '<div class="grid grid-cols-1 lg:grid-cols-12 gap-4">' +
                    '<div class="lg:col-span-7 e-card p-5 space-y-3.5">' +
                        '<div class="flex items-center justify-between"><h2 class="text-sm font-bold text-ink">Daily Work Log / Timesheet</h2><span class="text-[11px] text-muted">' + timesheets.length + ' Entry(s)</span></div>' +
                        '<div class="grid grid-cols-1 sm:grid-cols-12 gap-2.5 text-xs">' +
                            '<input id="erpTsSummary" type="text" placeholder="Task / deliverable worked on today..." class="sm:col-span-7 border border-line rounded-lg px-3 py-2 outline-none" />' +
                            '<input id="erpTsHours" type="number" min="1" max="16" value="8" placeholder="Hrs" class="sm:col-span-2 border border-line rounded-lg px-3 py-2 outline-none" />' +
                            '<button type="button" id="erpLogTsBtn" class="sm:col-span-3 py-2 px-3 rounded-full brand-grad text-xs font-semibold cursor-pointer">Log Work</button>' +
                        '</div>' +
                        (timesheets.length
                            ? '<div class="divide-y divide-line max-h-44 overflow-y-auto">' + timesheets.slice(0, 6).map(function (ts) {
                                return '<div class="py-2 flex items-center justify-between gap-2 text-xs"><div class="min-w-0"><span class="font-mono text-muted mr-2">' + escapeHtml(ts.date) + '</span><span class="text-ink font-medium">' + escapeHtml(ts.summary) + '</span></div><span class="px-2 py-0.5 rounded-full bg-canvas border border-line text-[10px] font-semibold text-ink shrink-0">' + escapeHtml(ts.hours) + 'h</span></div>';
                              }).join('') + '</div>'
                            : '<div class="text-xs text-muted">No timesheet entries logged yet.</div>') +
                    '</div>' +

                    '<div class="lg:col-span-5 e-card p-5 space-y-3.5">' +
                        '<div class="flex items-center justify-between"><h2 class="text-sm font-bold text-ink">IT Access &amp; Assigned Assets</h2><span class="text-[11px] text-muted">Live</span></div>' +
                        '<div class="grid grid-cols-1 gap-2">' +
                            provItems.map(function (it) {
                                var val = prov[it.k] || 'pending';
                                return '<div class="flex items-center justify-between text-xs p-2.5 rounded-xl bg-canvas border border-line"><span class="text-ink font-medium">' + it.label + '</span><span class="text-[10px] font-semibold px-2 py-0.5 rounded-full border ' + getStageBadgeClass(val) + '">' + escapeHtml(val) + '</span></div>';
                            }).join('') +
                        '</div>' +
                        (assets.length
                            ? '<div class="pt-2 border-t border-line space-y-1.5"><div class="text-[10px] font-bold uppercase tracking-wider text-muted">Assigned Hardware / Assets</div>' + assets.map(function (as) {
                                return '<div class="flex items-center justify-between text-xs p-2.5 rounded-xl bg-canvas border border-line"><span class="font-medium text-ink">' + escapeHtml(as.name) + '</span><span class="font-mono text-[11px] text-muted">' + escapeHtml(as.tag || as.status || 'Assigned') + '</span></div>';
                              }).join('') + '</div>'
                            : '') +
                    '</div>' +
                '</div>' +

                '<!-- 7. Reporting Contacts, Compensation, Activity & Onboarding Records -->' +
                '<div class="grid grid-cols-1 lg:grid-cols-12 gap-4">' +
                    '<div class="lg:col-span-4 e-card p-5 space-y-3">' +
                        '<div class="flex items-center justify-between"><h2 class="text-sm font-bold text-ink">Reporting &amp; Escalation</h2><button type="button" data-jump-tab="support" class="emp-jump-btn text-xs font-semibold text-ink hover:underline cursor-pointer">Help Desk &rarr;</button></div>' +
                        '<div class="space-y-2 text-xs">' +
                            '<div class="flex items-center justify-between p-3 rounded-xl bg-canvas border border-line"><span class="text-muted">Reporting Manager</span><strong class="text-ink">' + escapeHtml(e.reportingManager || 'Not Assigned') + '</strong></div>' +
                            '<div class="flex items-center justify-between p-3 rounded-xl bg-canvas border border-line"><span class="text-muted">HR Coordinator</span><strong class="text-ink">' + escapeHtml(e.hrCoordinator || 'Vforever People Desk') + '</strong></div>' +
                            '<div class="flex items-center justify-between p-3 rounded-xl bg-canvas border border-line"><span class="text-muted">IT Operations</span><strong class="text-ink">' + escapeHtml(e.itLead || 'Vforever IT Operations') + '</strong></div>' +
                            '<div class="flex items-center justify-between p-3 rounded-xl bg-canvas border border-line"><span class="text-muted">Compensation</span><strong class="text-ink">' + escapeHtml(e.compensation) + '</strong></div>' +
                        '</div>' +
                        (orient.meetingLink ? '<div class="p-3 rounded-xl bg-canvas border border-line flex items-center justify-between gap-2 text-xs"><span class="text-muted">Meeting Room</span><a href="' + escapeHtml(normalizeUrl(orient.meetingLink)) + '" target="_blank" rel="noopener noreferrer" class="font-semibold text-ink hover:underline">Join Link &rarr;</a></div>' : '') +
                    '</div>' +

                    '<div class="lg:col-span-4 e-card p-5 space-y-3">' +
                        '<div class="flex items-center justify-between"><h2 class="text-sm font-bold text-ink">Recent Activity</h2><span class="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-canvas border border-line text-muted">Audit</span></div>' +
                        (empLogs.length
                            ? '<div class="divide-y divide-line">' + empLogs.slice(0, 5).map(function (lg) {
                                var dt = lg.createdAt ? new Date(lg.createdAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
                                return '<div class="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2 text-xs"><div class="min-w-0 truncate"><span class="font-semibold text-ink">' + escapeHtml(lg.action) + '</span>' + (lg.detail ? ' <span class="text-muted">— ' + escapeHtml(lg.detail) + '</span>' : '') + '</div><span class="text-[10px] text-muted shrink-0 tabular-nums">' + escapeHtml(dt) + '</span></div>';
                              }).join('') + '</div>'
                            : '<div class="text-xs text-muted py-2">No recent activity yet.</div>') +
                    '</div>' +

                    '<div class="lg:col-span-4 e-card p-5 space-y-3">' +
                        '<div class="flex items-center justify-between"><h2 class="text-sm font-bold text-ink">Verified Onboarding Records</h2><span class="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 border border-emerald-500/30">12/12</span></div>' +
                        '<div class="grid grid-cols-2 gap-1.5">' +
                            stageDefs.map(function (sd) {
                                return '<button type="button" data-jump-tab="' + (stageTabMap[sd.key] || 'overview') + '" class="emp-jump-btn text-left p-2 rounded-lg bg-canvas hover:bg-[#E5E7EB] border border-line cursor-pointer flex items-center gap-1.5">' +
                                    '<span class="text-[10px] font-bold text-emerald-600 shrink-0">&#10003;</span>' +
                                    '<span class="text-[11px] font-medium text-ink truncate">' + escapeHtml(sd.title) + '</span>' +
                                '</button>';
                            }).join('') +
                        '</div>' +
                    '</div>' +
                '</div>' +
            '</div>';

        var punchInBtn = document.getElementById('erpPunchInBtn');
        if (punchInBtn) {
            punchInBtn.addEventListener('click', function () {
                var nowTime = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
                var nextAtt = [{ date: todayIso, clockIn: nowTime, clockOut: '', status: 'Present' }].concat(attendance.filter(function (a) { return a.date !== todayIso; }));
                saveEmployee({ erpData: Object.assign({}, erp, { attendance: nextAtt }), activityAction: 'Clock In', activityDetail: todayIso + ' at ' + nowTime }, 'Clocked in at ' + nowTime);
            });
        }
        var punchOutBtn = document.getElementById('erpPunchOutBtn');
        if (punchOutBtn) {
            punchOutBtn.addEventListener('click', function () {
                var nowTime = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
                var nextAtt = attendance.map(function (a) { return a.date === todayIso ? Object.assign({}, a, { clockOut: nowTime }) : a; });
                saveEmployee({ erpData: Object.assign({}, erp, { attendance: nextAtt }), activityAction: 'Clock Out', activityDetail: todayIso + ' at ' + nowTime }, 'Clocked out at ' + nowTime);
            });
        }
        document.getElementById('erpApplyLeaveBtn').addEventListener('click', function () {
            var type = document.getElementById('erpLeaveType').value;
            var fromDate = document.getElementById('erpLeaveFrom').value;
            var toDate = document.getElementById('erpLeaveTo').value;
            var reason = document.getElementById('erpLeaveReason').value.trim();
            if (!fromDate || !toDate || !reason) return showToast('Enter leave dates and reason.');
            var nextLeaves = [{ id: 'lv_' + Date.now(), type: type, fromDate: fromDate, toDate: toDate, reason: reason, status: 'pending', appliedAt: new Date().toISOString() }].concat(leaves);
            saveEmployee({ erpData: Object.assign({}, erp, { leaves: nextLeaves }), activityAction: 'Applied Leave: ' + type, activityDetail: fromDate + ' to ' + toDate }, 'Leave request submitted.');
        });
        document.getElementById('erpLogTsBtn').addEventListener('click', function () {
            var summary = document.getElementById('erpTsSummary').value.trim();
            var hours = Number(document.getElementById('erpTsHours').value) || 8;
            if (!summary) return showToast('Enter work summary.');
            var nextTs = [{ id: 'ts_' + Date.now(), date: todayIso, summary: summary, hours: hours, loggedAt: new Date().toISOString() }].concat(timesheets);
            saveEmployee({ erpData: Object.assign({}, erp, { timesheets: nextTs }), activityAction: 'Logged Work', activityDetail: hours + 'h — ' + summary.slice(0, 60) }, 'Work log saved.');
        });
        ensureCountdownTimer();
    }

    /* ---------------- EMPLOYEE PROFILE & DIGITAL ID TAB ---------------- */
    function renderProfileTab(el) {
        var e = empData;
        var initials = String(e.fullName || 'EM').trim().split(/\s+/).slice(0, 2).map(function (w) { return w.charAt(0).toUpperCase(); }).join('') || 'EM';
        var prov = e.itProvisioning || {};
        var isVerifiedId = prov.digitalId === 'verified' || prov.digitalId === 'completed' || prov.digitalId === 'active' || isEmployeePortalMode(e);
        var barcodeBars = [2, 1, 3, 1, 2, 2, 1, 3, 1, 1, 2, 3, 1, 2, 1, 2, 3, 1, 1, 2, 1, 3, 2, 1, 2];

        el.innerHTML =
            '<div class="grid grid-cols-1 lg:grid-cols-12 gap-5 anim-enter">' +
                '<div class="lg:col-span-5 space-y-3">' +
                    '<!-- Realistic Physical-Grade Corporate Smart ID Card -->' +
                    '<div id="empIdCardPrintable" class="relative rounded-[22px] overflow-hidden border border-white/15 shadow-2xl text-white" style="background: linear-gradient(155deg, #0B1020 0%, #151C36 48%, #1E1B4B 100%);">' +
                        '<!-- Subtle Security Grid Pattern -->' +
                        '<div class="absolute inset-0 opacity-[0.07] pointer-events-none" style="background-image: radial-gradient(#94A3B8 1px, transparent 1px); background-size: 16px 16px;"></div>' +
                        '<!-- Lanyard Punch Slot -->' +
                        '<div class="relative pt-3 pb-2 flex justify-center">' +
                            '<div class="w-16 h-2.5 rounded-full bg-[#06080F] border border-white/20 shadow-inner"></div>' +
                        '</div>' +
                        '<!-- Corporate Header Strip -->' +
                        '<div class="relative px-6 py-3 border-y border-white/10 bg-white/[0.04] flex items-center justify-between gap-2">' +
                            '<div class="flex items-center gap-2">' +
                                '<span class="w-6 h-6 rounded-lg bg-indigo-500/25 border border-indigo-400/40 flex items-center justify-center text-[11px] font-extrabold text-indigo-200">' + escapeHtml((empConfig.brandName || 'V').charAt(0).toUpperCase()) + '</span>' +
                                '<div>' +
                                    '<div class="text-xs font-bold tracking-wide uppercase">' + escapeHtml(empConfig.brandName || 'Vforever') + '</div>' +
                                    '<div class="text-[9px] tracking-[0.16em] uppercase text-white/60">Official Employee ID</div>' +
                                '</div>' +
                            '</div>' +
                            '<span class="px-2.5 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider border ' + (isVerifiedId ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40' : 'bg-amber-500/20 text-amber-300 border-amber-400/40') + '">' + (isVerifiedId ? '&#9679; Active Pass' : escapeHtml(prov.digitalId || 'Pending')) + '</span>' +
                        '</div>' +
                        '<!-- Main Identity Body -->' +
                        '<div class="relative p-6 space-y-5">' +
                            '<div class="flex items-center justify-between gap-3">' +
                                '<div class="flex items-center gap-4 min-w-0">' +
                                    '<div class="relative w-20 h-24 rounded-2xl bg-gradient-to-br from-indigo-500/30 to-slate-800/90 border-2 border-white/25 flex flex-col items-center justify-center shadow-lg shrink-0">' +
                                        '<span class="text-2xl font-extrabold tracking-tight text-white">' + escapeHtml(initials) + '</span>' +
                                        '<span class="mt-1 px-1.5 py-0.5 rounded bg-black/40 text-[8px] font-mono tracking-widest text-indigo-200 uppercase">Verified</span>' +
                                    '</div>' +
                                    '<div class="min-w-0 space-y-1">' +
                                        '<div class="text-[10px] font-semibold uppercase tracking-widest text-indigo-300">Employee</div>' +
                                        '<h1 class="text-lg font-bold leading-tight truncate">' + escapeHtml(e.fullName) + '</h1>' +
                                        '<div class="text-xs font-medium text-white/85 truncate">' + escapeHtml(e.role) + '</div>' +
                                        '<div class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-white/10 border border-white/15 font-mono text-[11px] font-semibold text-indigo-200">' + escapeHtml(e.empId) + '</div>' +
                                    '</div>' +
                                '</div>' +
                                '<!-- Smart EMV Chip -->' +
                                '<div class="hidden sm:flex flex-col items-end gap-1.5 shrink-0">' +
                                    '<svg class="w-10 h-8 rounded-md opacity-90" viewBox="0 0 40 32" fill="none">' +
                                        '<rect x="1" y="1" width="38" height="30" rx="5" fill="#D4AF37" fill-opacity="0.22" stroke="#FBBF24" stroke-opacity="0.6" stroke-width="1.2"/>' +
                                        '<path d="M1 11H14M26 11H39M1 21H14M26 21H39M14 1V31M26 1V31" stroke="#FBBF24" stroke-opacity="0.55" stroke-width="1"/>' +
                                    '</svg>' +
                                    '<span class="text-[8px] uppercase tracking-widest text-white/45">NFC Smart</span>' +
                                '</div>' +
                            '</div>' +
                            '<!-- Official Metadata Grid -->' +
                            '<div class="grid grid-cols-2 gap-2.5 p-3.5 rounded-2xl bg-black/25 border border-white/10 text-xs">' +
                                '<div><div class="text-[9px] uppercase tracking-wider text-white/50">Department</div><div class="font-semibold text-white mt-0.5">' + escapeHtml(e.department || 'Engineering') + '</div></div>' +
                                '<div><div class="text-[9px] uppercase tracking-wider text-white/50">Work Mode</div><div class="font-semibold text-white mt-0.5">' + escapeHtml(e.workMode || 'Remote') + '</div></div>' +
                                '<div><div class="text-[9px] uppercase tracking-wider text-white/50">Date of Joining</div><div class="font-semibold text-white tabular-nums mt-0.5">' + escapeHtml(e.joiningDate) + '</div></div>' +
                                '<div><div class="text-[9px] uppercase tracking-wider text-white/50">Reporting To</div><div class="font-semibold text-white truncate mt-0.5">' + escapeHtml(e.reportingManager || 'Assigned') + '</div></div>' +
                                '<div><div class="text-[9px] uppercase tracking-wider text-white/50">Base Location</div><div class="font-semibold text-white truncate mt-0.5">' + escapeHtml(e.city || 'India') + '</div></div>' +
                                '<div><div class="text-[9px] uppercase tracking-wider text-white/50">Contact</div><div class="font-semibold text-white tabular-nums truncate mt-0.5">' + escapeHtml(e.phone || e.email || 'On File') + '</div></div>' +
                            '</div>' +
                            '<!-- Barcode + Authorized Signatory Footer -->' +
                            '<div class="pt-3 border-t border-white/10 flex items-end justify-between gap-3">' +
                                '<div class="space-y-1">' +
                                    '<div class="flex items-center gap-[2px] h-7 bg-white/95 px-2 py-1 rounded">' +
                                        barcodeBars.map(function (w) { return '<span style="width:' + w + 'px;height:100%;background:#0F172A;display:inline-block;"></span>'; }).join('') +
                                    '</div>' +
                                    '<div class="text-[9px] font-mono tracking-widest text-white/55">' + escapeHtml(e.empId) + ' &bull; AUTH</div>' +
                                '</div>' +
                                '<div class="text-right">' +
                                    '<div class="text-[11px] italic font-semibold text-indigo-200">People Operations</div>' +
                                    '<div class="text-[9px] uppercase tracking-wider text-white/50 border-t border-white/20 pt-0.5 mt-0.5">Authorized Signatory</div>' +
                                '</div>' +
                            '</div>' +
                        '</div>' +
                    '</div>' +
                    '<div class="flex justify-end">' +
                        '<button type="button" id="epPrintIdBtn" class="px-4 py-2 rounded-full bg-surface border border-line hover:border-[var(--brand)] text-xs font-semibold text-ink cursor-pointer">Print / Save ID Card</button>' +
                    '</div>' +
                '</div>' +

                '<div class="lg:col-span-7 e-card p-6 space-y-4 h-fit">' +
                    '<div><h2 class="text-base font-bold text-ink">Personal &amp; Workspace Profile</h2><p class="text-xs text-muted mt-0.5">Keep your contact details, links, and bio up to date.</p></div>' +
                    '<div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">' +
                        '<div><label class="block text-[11px] text-muted mb-1">Email</label><input id="epEmail" type="email" value="' + escapeHtml(e.email || '') + '" class="w-full bg-canvas border border-line rounded-lg px-3 py-2 outline-none" /></div>' +
                        '<div><label class="block text-[11px] text-muted mb-1">Phone</label><input id="epPhone" type="text" value="' + escapeHtml(e.phone || '') + '" class="w-full bg-canvas border border-line rounded-lg px-3 py-2 outline-none" /></div>' +
                        '<div><label class="block text-[11px] text-muted mb-1">City</label><input id="epCity" type="text" value="' + escapeHtml(e.city || '') + '" class="w-full bg-canvas border border-line rounded-lg px-3 py-2 outline-none" /></div>' +
                        '<div><label class="block text-[11px] text-muted mb-1">GitHub URL</label><input id="epGithub" type="url" value="' + escapeHtml(e.github || '') + '" class="w-full bg-canvas border border-line rounded-lg px-3 py-2 outline-none" /></div>' +
                        '<div><label class="block text-[11px] text-muted mb-1">LinkedIn URL</label><input id="epLinkedin" type="url" value="' + escapeHtml(e.linkedin || '') + '" class="w-full bg-canvas border border-line rounded-lg px-3 py-2 outline-none" /></div>' +
                        '<div><label class="block text-[11px] text-muted mb-1">Portfolio URL</label><input id="epPortfolio" type="url" value="' + escapeHtml(e.portfolio || '') + '" class="w-full bg-canvas border border-line rounded-lg px-3 py-2 outline-none" /></div>' +
                        '<div class="sm:col-span-2"><label class="block text-[11px] text-muted mb-1">Bio / Role Summary</label><textarea id="epBio" rows="3" class="w-full bg-canvas border border-line rounded-lg p-3 outline-none">' + escapeHtml(e.bio || '') + '</textarea></div>' +
                    '</div>' +
                    '<div class="flex justify-end"><button type="button" id="epSaveProfileBtn" class="px-5 py-2.5 rounded-full brand-grad text-xs font-semibold cursor-pointer">Save Profile</button></div>' +
                '</div>' +
            '</div>';

        var printBtn = document.getElementById('epPrintIdBtn');
        if (printBtn) printBtn.addEventListener('click', function () { window.print(); });

        document.getElementById('epSaveProfileBtn').addEventListener('click', function () {
            saveEmployee({
                email: document.getElementById('epEmail').value.trim(),
                phone: document.getElementById('epPhone').value.trim(),
                city: document.getElementById('epCity').value.trim(),
                github: document.getElementById('epGithub').value.trim(),
                linkedin: document.getElementById('epLinkedin').value.trim(),
                portfolio: document.getElementById('epPortfolio').value.trim(),
                bio: document.getElementById('epBio').value.trim(),
                activityAction: 'Updated Employee Profile'
            }, 'Employee profile saved.');
        });
    }

    /* ---------------- TAB 2: KYC (STAGE 01) ---------------- */
    function renderKycTab(el) {
        var e = empData;
        var st = (e.stageStatuses && e.stageStatuses.s1_kyc) || { status: 'pending' };
        var k = e.kycData || {};
        var sub = subTabs.kyc || 'identity';
        var kycUrl = normalizeUrl(e.kycLink);

        var subHtml = '';
        if (sub === 'identity') {
            subHtml =
                '<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">' +
                    '<div><label class="block text-xs font-medium text-ink mb-1">PAN Number</label><input id="kycPan" type="text" value="' + escapeHtml(k.pan || '') + '" placeholder="ABCDE1234F" class="w-full bg-canvas border border-line rounded-lg px-3 py-2 text-xs uppercase outline-none" /></div>' +
                    '<div><label class="block text-xs font-medium text-ink mb-1">Aadhaar / Govt ID URL</label><input id="kycAadhaarUrl" type="url" value="' + escapeHtml(k.aadhaarUrl || '') + '" placeholder="https://drive.google.com/..." class="w-full bg-canvas border border-line rounded-lg px-3 py-2 text-xs outline-none" /></div>' +
                    '<div><label class="block text-xs font-medium text-ink mb-1">Passport / Voter ID URL (Optional)</label><input id="kycPassportUrl" type="url" value="' + escapeHtml(k.passportUrl || '') + '" placeholder="https://..." class="w-full bg-canvas border border-line rounded-lg px-3 py-2 text-xs outline-none" /></div>' +
                    '<div><label class="block text-xs font-medium text-ink mb-1">Live Photo / Selfie URL</label><input id="kycPhotoUrl" type="url" value="' + escapeHtml(k.photoUrl || '') + '" placeholder="https://..." class="w-full bg-canvas border border-line rounded-lg px-3 py-2 text-xs outline-none" /></div>' +
                '</div>';
        } else if (sub === 'address') {
            subHtml =
                '<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">' +
                    '<div class="sm:col-span-2"><label class="block text-xs font-medium text-ink mb-1">Current Residential Address</label><textarea id="kycCurrAddr" rows="2" class="w-full bg-canvas border border-line rounded-lg p-2.5 text-xs outline-none">' + escapeHtml(k.currentAddress || '') + '</textarea></div>' +
                    '<div class="sm:col-span-2"><label class="block text-xs font-medium text-ink mb-1">Permanent Address</label><textarea id="kycPermAddr" rows="2" class="w-full bg-canvas border border-line rounded-lg p-2.5 text-xs outline-none">' + escapeHtml(k.permanentAddress || '') + '</textarea></div>' +
                    '<div><label class="block text-xs font-medium text-ink mb-1">Pincode &amp; City</label><input id="kycPincode" type="text" value="' + escapeHtml(k.pincode || e.city || '') + '" class="w-full bg-canvas border border-line rounded-lg px-3 py-2 text-xs outline-none" /></div>' +
                    '<div><label class="block text-xs font-medium text-ink mb-1">Address Proof URL</label><input id="kycAddrProofUrl" type="url" value="' + escapeHtml(k.addressProofUrl || '') + '" class="w-full bg-canvas border border-line rounded-lg px-3 py-2 text-xs outline-none" /></div>' +
                '</div>';
        } else {
            subHtml =
                '<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">' +
                    '<div><label class="block text-xs font-medium text-ink mb-1">Father / Mother Full Name</label><input id="kycParent" type="text" value="' + escapeHtml(k.parentName || '') + '" class="w-full bg-canvas border border-line rounded-lg px-3 py-2 text-xs outline-none" /></div>' +
                    '<div><label class="block text-xs font-medium text-ink mb-1">Blood Group</label><input id="kycBlood" type="text" value="' + escapeHtml(k.bloodGroup || '') + '" placeholder="O+, A+, B+..." class="w-full bg-canvas border border-line rounded-lg px-3 py-2 text-xs outline-none" /></div>' +
                    '<div><label class="block text-xs font-medium text-ink mb-1">Primary Emergency Contact</label><input id="kycEmg1" type="text" value="' + escapeHtml(k.emergency1 || '') + '" placeholder="Name & Phone" class="w-full bg-canvas border border-line rounded-lg px-3 py-2 text-xs outline-none" /></div>' +
                    '<div><label class="block text-xs font-medium text-ink mb-1">Secondary Emergency Contact</label><input id="kycEmg2" type="text" value="' + escapeHtml(k.emergency2 || '') + '" placeholder="Name & Phone" class="w-full bg-canvas border border-line rounded-lg px-3 py-2 text-xs outline-none" /></div>' +
                '</div>';
        }

        var extKycSt = k.externalKycStatus || (e.kycSubmitted ? 'submitted' : 'pending');
        var manKycSt = k.manualKycStatus || 'pending';

        el.innerHTML =
            '<div class="space-y-5 anim-enter">' +
                '<div class="e-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">' +
                    '<div><div class="flex flex-wrap items-center gap-2"><h1 class="text-base font-bold text-ink">Stage 01 — Dual Mandatory KYC Verification</h1><span class="text-[10px] font-semibold px-2.5 py-0.5 rounded-full border ' + getStageBadgeClass(st.status) + '">Stage: ' + escapeHtml(st.status) + '</span><span class="text-[10px] font-semibold px-2.5 py-0.5 rounded-full border ' + getStageBadgeClass(extKycSt) + '">External: ' + escapeHtml(extKycSt) + '</span><span class="text-[10px] font-semibold px-2.5 py-0.5 rounded-full border ' + getStageBadgeClass(manKycSt) + '">Manual: ' + escapeHtml(manKycSt) + '</span></div>' +
                    '<p class="text-xs text-muted mt-1">Both External KYC Verification and Manual PAN/Aadhaar KYC are mandatory to clear Stage 01.</p>' +
                    (st.adminNote ? '<p class="text-xs text-amber-600 mt-1">' + escapeHtml(st.adminNote) + '</p>' : '') + '</div>' +
                '</div>' +

                '<div data-locked="' + (!kycUrl ? 'true' : 'false') + '" class="e-card p-4 sm:p-5 space-y-3.5 border-l-[3px] border-l-[var(--brand)]">' +
                    '<div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">' +
                        '<div class="space-y-1"><div class="flex flex-wrap items-center gap-2"><span class="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-ink">Step 1 of 2 &middot; Mandatory</span><h2 class="text-sm font-bold text-ink">External KYC Verification</h2></div><p class="text-xs text-muted">Open the external verification portal, complete your check, and save the Reference ID below.</p></div>' +
                        (kycUrl ? '<button type="button" id="openKycLinkBtn" data-url="' + escapeHtml(kycUrl) + '" class="px-4 py-2.5 rounded-full brand-grad text-xs font-semibold cursor-pointer shrink-0">Open KYC Verification &rarr;</button>' : '<span title="Locked" class="w-9 h-9 rounded-full bg-red-500/10 border border-red-500/25 flex items-center justify-center text-red-500 shrink-0 self-start sm:self-auto"><svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"/></svg></span>') +
                    '</div>' +
                    '<div class="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pt-3 border-t border-line ' + (!kycUrl ? 'opacity-50' : '') + '">' +
                        '<input id="kycRefInput" type="text" ' + (!kycUrl ? 'disabled ' : '') + 'value="' + escapeHtml(e.kycRefNote || '') + '" placeholder="Enter External KYC Reference ID / Completion Note..." class="sm:col-span-8 bg-canvas border border-line rounded-xl px-3 py-2 text-xs outline-none" />' +
                        '<button type="button" id="markKycSubBtn" ' + (!kycUrl ? 'disabled ' : '') + 'class="sm:col-span-4 py-2 px-4 rounded-xl bg-canvas hover:bg-[#E5E7EB] border border-line text-xs font-semibold text-ink ' + (!kycUrl ? 'cursor-not-allowed' : 'cursor-pointer') + '">' + (e.kycSubmitted ? 'Update External KYC ✓' : 'Save External KYC') + '</button>' +
                    '</div>' +
                '</div>' +

                '<div class="e-card p-4 sm:p-5 space-y-4">' +
                    '<div class="flex items-center gap-2"><span class="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-ink">Step 2 of 2 &middot; Mandatory</span><h2 class="text-sm font-bold text-ink">Manual PAN, Aadhaar &amp; Address KYC</h2></div>' +
                    '<div class="flex flex-wrap gap-1.5 border-b border-line pb-3">' +
                        [{ id: 'identity', label: 'Identity Proofs' }, { id: 'address', label: 'Addresses' }, { id: 'family', label: 'Family & Emergency' }].map(function (t) {
                            return '<button type="button" data-ksub="' + t.id + '" class="kyc-sub-btn px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer border ' + (sub === t.id ? 'bg-[var(--brand)] text-white border-[var(--brand)]' : 'bg-[#1A1E2B] text-[#94A3B8] border-white/10 hover:bg-[#23283A] hover:text-white') + '">' + t.label + '</button>';
                        }).join('') +
                    '</div>' +
                    subHtml +
                    '<div class="flex justify-end pt-2"><button type="button" id="saveKycBtn" class="px-5 py-2.5 rounded-full brand-grad text-xs font-semibold cursor-pointer">Save Manual Details</button></div>' +
                '</div>' +

                '<div class="e-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-canvas">' +
                    '<div><p class="text-xs font-bold text-ink">Stage 01 Readiness</p><p class="text-[11px] text-muted">Both Step 1 (External KYC) and Step 2 (Manual KYC) are required for Stage 01 approval.</p></div>' +
                    '<div class="flex flex-wrap items-center gap-2">' +
                        '<span class="px-2.5 py-1 rounded-full text-[11px] font-semibold border ' + (e.kycVerified ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : (e.kycSubmitted ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-surface text-muted border-line')) + '">External KYC: ' + (e.kycVerified ? 'Verified' : (e.kycSubmitted ? 'Submitted' : 'Pending')) + '</span>' +
                        '<span class="px-2.5 py-1 rounded-full text-[11px] font-semibold border ' + (k.manualKycStatus === 'verified' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : (k.manualKycStatus === 'submitted' ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-surface text-muted border-line')) + '">Manual KYC: ' + (k.manualKycStatus === 'verified' ? 'Verified' : (k.manualKycStatus === 'submitted' ? 'Submitted' : 'Pending')) + '</span>' +
                    '</div>' +
                '</div>' +
            '</div>';

        var kBtn = document.getElementById('openKycLinkBtn');
        if (kBtn) kBtn.addEventListener('click', function () { window.open(kBtn.getAttribute('data-url'), '_blank', 'noopener,noreferrer'); });

        document.getElementById('markKycSubBtn').addEventListener('click', function () {
            if (!kycUrl) {
                playUiSound('error');
                return showToast('External KYC is locked until Admin assigns the link.');
            }
            var ref = document.getElementById('kycRefInput').value.trim();
            var nextKyc = Object.assign({}, k, { externalKycStatus: 'submitted' });
            saveEmployee({ kycSubmitted: true, kycRefNote: ref, kycData: nextKyc, submitStage: 's1_kyc', activityAction: 'Submitted External KYC Confirmation', activityDetail: ref }, 'External KYC marked as submitted.');
        });

        el.querySelectorAll('.kyc-sub-btn').forEach(function (b) {
            b.addEventListener('click', function () { subTabs.kyc = b.getAttribute('data-ksub'); renderKycTab(el); });
        });

        document.getElementById('saveKycBtn').addEventListener('click', function () {
            var next = Object.assign({}, k, { manualKycStatus: 'submitted' });
            if (sub === 'identity') {
                next.pan = document.getElementById('kycPan').value.trim().toUpperCase();
                next.aadhaarUrl = document.getElementById('kycAadhaarUrl').value.trim();
                next.passportUrl = document.getElementById('kycPassportUrl').value.trim();
                next.photoUrl = document.getElementById('kycPhotoUrl').value.trim();
            } else if (sub === 'address') {
                next.currentAddress = document.getElementById('kycCurrAddr').value.trim();
                next.permanentAddress = document.getElementById('kycPermAddr').value.trim();
                next.pincode = document.getElementById('kycPincode').value.trim();
                next.addressProofUrl = document.getElementById('kycAddrProofUrl').value.trim();
            } else {
                next.parentName = document.getElementById('kycParent').value.trim();
                next.bloodGroup = document.getElementById('kycBlood').value.trim();
                next.emergency1 = document.getElementById('kycEmg1').value.trim();
                next.emergency2 = document.getElementById('kycEmg2').value.trim();
            }
            saveEmployee({ kycData: next, submitStage: 's1_kyc', activityAction: 'Updated Stage 01 KYC Details' }, 'KYC details saved.');
        });
    }

    /* ---------------- TAB 3: BGV & REFERENCES (STAGES 02 & 03) ---------------- */
    function renderBgvTab(el) {
        var e = empData;
        var acc2 = getStageAccess(e, 's2_bgv');
        if (!acc2.allowed) { el.innerHTML = renderLockedGate('02', 'Academic & Background Verification', acc2.reason); return; }
        var st2 = (e.stageStatuses && e.stageStatuses.s2_bgv) || { status: 'pending' };
        var st3 = (e.stageStatuses && e.stageStatuses.s3_refs) || { status: 'pending' };
        var b = e.bgvData || {};
        var sub = subTabs.bgv || 'academics';
        var refs = Array.isArray(b.references) && b.references.length === 3 ? b.references : [{ role: 'College Faculty' }, { role: 'Project Mentor' }, { role: 'Peer / Team Lead' }];

        var subHtml = '';
        if (sub === 'academics') {
            subHtml =
                '<div class="p-3.5 rounded-xl bg-emerald-500/5 border border-emerald-500/30 text-xs space-y-1">' +
                    '<div class="font-semibold text-emerald-600">College NOC Status</div>' +
                    '<div class="text-ink">' + escapeHtml(b.collegeNocNote || 'Pre-Sem Joining — Final exams pending, so College NOC not required at this stage') + '</div>' +
                '</div>' +
                '<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">' +
                    '<div><label class="block text-xs font-medium text-ink mb-1">10th Board, Year &amp; %</label><input id="bgv10" type="text" value="' + escapeHtml(b.tenthDetails || '') + '" placeholder="CBSE, 2020, 92%" class="w-full bg-canvas border border-line rounded-lg px-3 py-2 text-xs outline-none" /></div>' +
                    '<div><label class="block text-xs font-medium text-ink mb-1">10th Marksheet URL</label><input id="bgv10Url" type="url" value="' + escapeHtml(b.tenthUrl || '') + '" class="w-full bg-canvas border border-line rounded-lg px-3 py-2 text-xs outline-none" /></div>' +
                    '<div><label class="block text-xs font-medium text-ink mb-1">12th Board, Year &amp; %</label><input id="bgv12" type="text" value="' + escapeHtml(b.twelfthDetails || '') + '" placeholder="CBSE, 2022, 89%" class="w-full bg-canvas border border-line rounded-lg px-3 py-2 text-xs outline-none" /></div>' +
                    '<div><label class="block text-xs font-medium text-ink mb-1">12th Marksheet URL</label><input id="bgv12Url" type="url" value="' + escapeHtml(b.twelfthUrl || '') + '" class="w-full bg-canvas border border-line rounded-lg px-3 py-2 text-xs outline-none" /></div>' +
                    '<div><label class="block text-xs font-medium text-ink mb-1">University / College &amp; Roll No.</label><input id="bgvUniv" type="text" value="' + escapeHtml(b.university || '') + '" class="w-full bg-canvas border border-line rounded-lg px-3 py-2 text-xs outline-none" /></div>' +
                    '<div><label class="block text-xs font-medium text-ink mb-1">All-Semesters Marksheet URL</label><input id="bgvGradUrl" type="url" value="' + escapeHtml(b.gradUrl || '') + '" class="w-full bg-canvas border border-line rounded-lg px-3 py-2 text-xs outline-none" /></div>' +
                    '<div><label class="block text-xs font-medium text-ink mb-1">Resume URL</label><input id="bgvResumeUrl" type="url" value="' + escapeHtml(b.resumeUrl || '') + '" class="w-full bg-canvas border border-line rounded-lg px-3 py-2 text-xs outline-none" /></div>' +
                    '<div><label class="block text-xs font-medium text-ink mb-1">College ID URL</label><input id="bgvCidUrl" type="url" value="' + escapeHtml(b.collegeIdUrl || '') + '" class="w-full bg-canvas border border-line rounded-lg px-3 py-2 text-xs outline-none" /></div>' +
                '</div>';
        } else if (sub === 'gap') {
            subHtml =
                '<div class="space-y-3">' +
                    '<div><label class="block text-xs font-medium text-ink mb-1">Past Internship / Employment (if any)</label><textarea id="bgvPastExp" rows="2" placeholder="Company, Role, Duration..." class="w-full bg-canvas border border-line rounded-lg p-2.5 text-xs outline-none">' + escapeHtml(b.pastExperience || '') + '</textarea></div>' +
                    '<div><label class="block text-xs font-medium text-ink mb-1">Academic / Career Gap Explanation (write "None" if no gap)</label><textarea id="bgvGap" rows="2" class="w-full bg-canvas border border-line rounded-lg p-2.5 text-xs outline-none">' + escapeHtml(b.gapExplanation || '') + '</textarea></div>' +
                '</div>';
        } else {
            subHtml =
                '<div class="space-y-3">' +
                    refs.map(function (rf, i) {
                        return '<div class="p-3.5 rounded-xl bg-canvas border border-line grid grid-cols-1 sm:grid-cols-4 gap-2">' +
                            '<div class="sm:col-span-4 text-[11px] font-semibold text-ink">Reference 0' + (i + 1) + ' (' + escapeHtml(rf.role || 'Reference') + ')</div>' +
                            '<input id="refName-' + i + '" type="text" value="' + escapeHtml(rf.name || '') + '" placeholder="Full Name" class="bg-surface border border-line rounded-lg px-2.5 py-1.5 text-xs outline-none" />' +
                            '<input id="refDesg-' + i + '" type="text" value="' + escapeHtml(rf.designation || '') + '" placeholder="Designation" class="bg-surface border border-line rounded-lg px-2.5 py-1.5 text-xs outline-none" />' +
                            '<input id="refPhone-' + i + '" type="text" value="' + escapeHtml(rf.phone || '') + '" placeholder="Phone" class="bg-surface border border-line rounded-lg px-2.5 py-1.5 text-xs outline-none" />' +
                            '<input id="refEmail-' + i + '" type="email" value="' + escapeHtml(rf.email || '') + '" placeholder="Email" class="bg-surface border border-line rounded-lg px-2.5 py-1.5 text-xs outline-none" />' +
                        '</div>';
                    }).join('') +
                '</div>';
        }

        el.innerHTML =
            '<div class="space-y-5 anim-enter">' +
                '<div class="e-card p-5 flex flex-wrap items-center justify-between gap-3">' +
                    '<div><h1 class="text-base font-bold text-ink">Stages 02 &amp; 03 — Academic BGV &amp; 3 References</h1></div>' +
                    '<div class="flex gap-2"><span class="text-[10px] font-semibold px-2.5 py-0.5 rounded-full border ' + getStageBadgeClass(st2.status) + '">BGV: ' + escapeHtml(st2.status) + '</span><span class="text-[10px] font-semibold px-2.5 py-0.5 rounded-full border ' + getStageBadgeClass(st3.status) + '">Refs: ' + escapeHtml(st3.status) + '</span></div>' +
                '</div>' +
                '<div class="e-card p-5 space-y-4">' +
                    '<div class="flex flex-wrap gap-1.5 border-b border-line pb-3">' +
                        [{ id: 'academics', label: 'Academics & College NOC' }, { id: 'gap', label: 'Experience / Gap' }, { id: 'exams', label: 'University Exam Dates' }, { id: 'refs', label: '3 Mandatory References' }].map(function (t) {
                            return '<button type="button" data-bsub="' + t.id + '" class="bgv-sub-btn px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer border ' + (sub === t.id ? 'bg-[var(--brand)] text-white border-[var(--brand)]' : 'bg-[#1A1E2B] text-[#94A3B8] border-white/10 hover:bg-[#23283A] hover:text-white') + '">' + t.label + '</button>';
                        }).join('') +
                    '</div>' +
                    subHtml +
                    '<div class="flex justify-end pt-2"><button type="button" id="saveBgvBtn" class="px-5 py-2 rounded-lg brand-grad text-xs font-semibold cursor-pointer">' + (sub === 'refs' ? 'Save &amp; Submit References (Stage 03)' : 'Save &amp; Submit BGV (Stage 02)') + '</button></div>' +
                '</div>' +
            '</div>';

        el.querySelectorAll('.bgv-sub-btn').forEach(function (btn) {
            btn.addEventListener('click', function () { subTabs.bgv = btn.getAttribute('data-bsub'); renderBgvTab(el); });
        });

        var addEx = document.getElementById('addExamBtn');
        if (addEx) {
            addEx.addEventListener('click', function () {
                var dt = document.getElementById('exDateInp').value;
                var subj = document.getElementById('exSubjInp').value.trim();
                var mode = document.getElementById('exModeInp').value;
                if (!dt || !subj) return showToast('Enter exam date and subject.');
                var list = Array.isArray(b.examDates) ? b.examDates.slice() : [];
                list.push({ date: dt, subject: subj, mode: mode });
                saveEmployee({ bgvData: Object.assign({}, b, { examDates: list }), activityAction: 'Added University Exam Date', activityDetail: dt + ' · ' + subj }, 'Exam date added.');
            });
        }

        el.querySelectorAll('.del-exam-btn').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var idx = Number(btn.getAttribute('data-del-ex'));
                var list = Array.isArray(b.examDates) ? b.examDates.slice() : [];
                list.splice(idx, 1);
                saveEmployee({ bgvData: Object.assign({}, b, { examDates: list }), activityAction: 'Removed University Exam Date' }, 'Exam date removed.');
            });
        });

        document.getElementById('saveBgvBtn').addEventListener('click', function () {
            var next = Object.assign({}, b);
            var stageToSubmit = 's2_bgv';
            if (sub === 'exams') {
                saveEmployee({ bgvData: next, submitStage: 's2_bgv', activityAction: 'Saved Exam Schedule' }, 'Exam schedule saved.');
                return;
            }
            if (sub === 'academics') {
                next.tenthDetails = document.getElementById('bgv10').value.trim();
                next.tenthUrl = document.getElementById('bgv10Url').value.trim();
                next.twelfthDetails = document.getElementById('bgv12').value.trim();
                next.twelfthUrl = document.getElementById('bgv12Url').value.trim();
                next.university = document.getElementById('bgvUniv').value.trim();
                next.gradUrl = document.getElementById('bgvGradUrl').value.trim();
                next.resumeUrl = document.getElementById('bgvResumeUrl').value.trim();
                next.collegeIdUrl = document.getElementById('bgvCidUrl').value.trim();
            } else if (sub === 'gap') {
                next.pastExperience = document.getElementById('bgvPastExp').value.trim();
                next.gapExplanation = document.getElementById('bgvGap').value.trim();
            } else if (sub === 'exams') {
            var examList = Array.isArray(b.examDates) ? b.examDates : [];
            subHtml =
                '<div class="space-y-3">' +
                    '<div class="grid grid-cols-1 sm:grid-cols-12 gap-2">' +
                        '<input id="exDateInp" type="date" class="sm:col-span-3 bg-canvas border border-line rounded-lg px-2.5 py-1.5 text-xs outline-none" />' +
                        '<input id="exSubjInp" type="text" placeholder="Exam Subject / Paper Name" class="sm:col-span-5 bg-canvas border border-line rounded-lg px-2.5 py-1.5 text-xs outline-none" />' +
                        '<select id="exModeInp" class="sm:col-span-2 bg-canvas border border-line rounded-lg px-2 py-1.5 text-xs outline-none"><option value="Offline">Offline</option><option value="Online">Online</option><option value="Viva">Viva</option></select>' +
                        '<button type="button" id="addExamBtn" class="sm:col-span-2 py-1.5 px-3 rounded-lg brand-grad text-xs font-semibold cursor-pointer">Add Exam</button>' +
                    '</div>' +
                    (examList.length ? '<div class="divide-y divide-line border border-line rounded-xl overflow-hidden">' + examList.map(function (ex, xi) {
                        return '<div class="p-3 bg-canvas flex items-center justify-between gap-2 text-xs"><div><strong class="text-ink">' + escapeHtml(ex.date) + '</strong> &middot; ' + escapeHtml(ex.subject) + ' <span class="text-muted">(' + escapeHtml(ex.mode) + ')</span></div><button type="button" data-del-ex="' + xi + '" class="del-exam-btn text-red-600 text-[11px] cursor-pointer">Remove</button></div>';
                    }).join('') + '</div>' : '<div class="p-4 text-center text-xs text-muted border border-line rounded-xl bg-canvas">No upcoming exam dates added.</div>') +
                '</div>';
        } else {
                stageToSubmit = 's3_refs';
                next.references = [0, 1, 2].map(function (i) {
                    return {
                        role: refs[i] ? refs[i].role : 'Reference',
                        name: document.getElementById('refName-' + i).value.trim(),
                        designation: document.getElementById('refDesg-' + i).value.trim(),
                        phone: document.getElementById('refPhone-' + i).value.trim(),
                        email: document.getElementById('refEmail-' + i).value.trim()
                    };
                });
            }
            saveEmployee({ bgvData: next, submitStage: stageToSubmit, activityAction: 'Submitted ' + stageToSubmit }, 'Saved & submitted for review.');
        });
    }

    /* ---------------- TAB 4: PAYROLL & TAX (STAGE 04) ---------------- */
    function renderPayrollTab(el) {
        var e = empData;
        var acc = getStageAccess(e, 's4_payroll');
        if (!acc.allowed) { el.innerHTML = renderLockedGate('04', 'Bank, Tax & Payroll Setup', acc.reason); return; }
        var st = (e.stageStatuses && e.stageStatuses.s4_payroll) || { status: 'pending' };
        var p = e.payrollData || {};

        el.innerHTML =
            '<div class="space-y-5 anim-enter">' +
                '<div class="e-card p-5 flex flex-wrap items-center justify-between gap-3">' +
                    '<div><h1 class="text-base font-bold text-ink">Stage 04 — Bank, Tax &amp; Payroll Setup</h1><p class="text-xs text-muted mt-0.5">Compensation: <strong class="text-ink">' + escapeHtml(e.compensation) + '</strong> &middot; Probation: <strong class="text-ink">' + escapeHtml(e.probationPeriod) + '</strong></p></div>' +
                    '<span class="text-[10px] font-semibold px-2.5 py-0.5 rounded-full border ' + getStageBadgeClass(st.status) + '">' + escapeHtml(st.status) + '</span>' +
                '</div>' +
                '<div class="e-card p-5 space-y-4">' +
                    '<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">' +
                        '<div><label class="block text-xs font-medium text-ink mb-1">Account Holder Name</label><input id="payHolder" type="text" value="' + escapeHtml(p.holderName || e.fullName) + '" class="w-full bg-canvas border border-line rounded-lg px-3 py-2 text-xs outline-none" /></div>' +
                        '<div><label class="block text-xs font-medium text-ink mb-1">Bank Name &amp; Branch</label><input id="payBank" type="text" value="' + escapeHtml(p.bankName || '') + '" class="w-full bg-canvas border border-line rounded-lg px-3 py-2 text-xs outline-none" /></div>' +
                        '<div><label class="block text-xs font-medium text-ink mb-1">IFSC Code</label><input id="payIfsc" type="text" value="' + escapeHtml(p.ifsc || '') + '" class="w-full bg-canvas border border-line rounded-lg px-3 py-2 text-xs uppercase outline-none" /></div>' +
                        '<div><label class="block text-xs font-medium text-ink mb-1">Account Number</label><input id="payAcc" type="text" value="' + escapeHtml(p.accountNumber || '') + '" class="w-full bg-canvas border border-line rounded-lg px-3 py-2 text-xs tabular-nums outline-none" /></div>' +
                        '<div><label class="block text-xs font-medium text-ink mb-1">Confirm Account Number</label><input id="payAcc2" type="text" value="' + escapeHtml(p.accountNumber || '') + '" class="w-full bg-canvas border border-line rounded-lg px-3 py-2 text-xs tabular-nums outline-none" /></div>' +
                        '<div><label class="block text-xs font-medium text-ink mb-1">UPI ID</label><input id="payUpi" type="text" value="' + escapeHtml(p.upiId || '') + '" class="w-full bg-canvas border border-line rounded-lg px-3 py-2 text-xs outline-none" /></div>' +
                        '<div><label class="block text-xs font-medium text-ink mb-1">Cancelled Cheque / Passbook URL</label><input id="payCheque" type="url" value="' + escapeHtml(p.chequeUrl || '') + '" class="w-full bg-canvas border border-line rounded-lg px-3 py-2 text-xs outline-none" /></div>' +
                        '<div><label class="block text-xs font-medium text-ink mb-1">Tax Regime</label><select id="payTax" class="w-full bg-canvas border border-line rounded-lg px-3 py-2 text-xs outline-none"><option value="New Regime"' + (p.taxRegime === 'New Regime' ? ' selected' : '') + '>New Regime</option><option value="Old Regime"' + (p.taxRegime === 'Old Regime' ? ' selected' : '') + '>Old Regime</option></select></div>' +
                        '<div class="flex items-end pb-2"><label class="inline-flex items-center gap-2 text-xs text-ink cursor-pointer"><input id="payPanLink" type="checkbox"' + (p.panAadhaarLinked ? ' checked' : '') + ' /><span>PAN &amp; Aadhaar Linked</span></label></div>' +
                    '</div>' +
                    '<div class="flex justify-end"><button type="button" id="savePayBtn" class="px-5 py-2 rounded-lg brand-grad text-xs font-semibold cursor-pointer">Save &amp; Submit Stage 04</button></div>' +
                '</div>' +
            '</div>';

        document.getElementById('savePayBtn').addEventListener('click', function () {
            var a1 = document.getElementById('payAcc').value.trim();
            var a2 = document.getElementById('payAcc2').value.trim();
            if (a1 && a1 !== a2) return showToast('Account numbers do not match.');
            var next = {
                holderName: document.getElementById('payHolder').value.trim(),
                bankName: document.getElementById('payBank').value.trim(),
                ifsc: document.getElementById('payIfsc').value.trim().toUpperCase(),
                accountNumber: a1,
                upiId: document.getElementById('payUpi').value.trim(),
                chequeUrl: document.getElementById('payCheque').value.trim(),
                taxRegime: document.getElementById('payTax').value,
                panAadhaarLinked: document.getElementById('payPanLink').checked
            };
            saveEmployee({ payrollData: next, submitStage: 's4_payroll', activityAction: 'Submitted Payroll & Bank Details' }, 'Payroll details submitted.');
        });
    }

    /* ---------------- TAB 5: COMPLIANCE, LEGAL & QUIZ (STAGES 05 & 06) ---------------- */
    function renderComplianceTab(el) {
        var e = empData;
        var acc5 = getStageAccess(e, 's5_legal');
        if (!acc5.allowed) { el.innerHTML = renderLockedGate('05', '7-Clause Legal & Compliance', acc5.reason); return; }
        var st5 = (e.stageStatuses && e.stageStatuses.s5_legal) || { status: 'pending' };
        var st6 = (e.stageStatuses && e.stageStatuses.s6_quiz) || { status: 'pending' };
        var comp = e.complianceData || {};
        var signed = comp.signedClauses || {};
        var sub = subTabs.compliance || 'legal';
        var clauses = empConfig.clauses || [];
        var quiz = empConfig.quiz || [];

        var subHtml = '';
        if (sub === 'legal') {
            subHtml =
                '<div class="space-y-3">' +
                    clauses.map(function (cl) {
                        var isChk = Boolean(signed[cl.id]);
                        return '<div class="p-4 rounded-xl bg-canvas border border-line space-y-2">' +
                            '<label class="flex items-start gap-2.5 cursor-pointer"><input type="checkbox" data-cl-id="' + escapeHtml(cl.id) + '" class="clause-chk mt-0.5"' + (isChk ? ' checked' : '') + ' />' +
                            '<div><div class="text-xs font-semibold text-ink">' + escapeHtml(cl.title) + '</div><p class="text-xs text-muted mt-1 leading-relaxed">' + escapeHtml(cl.text) + '</p></div></label>' +
                        '</div>';
                    }).join('') +
                    '<div class="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pt-2">' +
                        '<input id="legalSigInp" type="text" value="' + escapeHtml(comp.legalSignature || '') + '" placeholder="Type Full Legal Name as Digital Signature..." class="sm:col-span-8 bg-canvas border border-line rounded-lg px-3 py-2 text-xs outline-none" />' +
                        '<button type="button" id="submitLegalBtn" class="sm:col-span-4 py-2 px-4 rounded-lg brand-grad text-xs font-semibold cursor-pointer">Sign All Clauses (Stage 05)</button>' +
                    '</div>' +
                '</div>';
        } else if (sub === 'integrity') {
            subHtml =
                '<div class="space-y-3">' +
                    '<label class="flex items-start gap-2.5 p-4 rounded-xl bg-canvas border border-line cursor-pointer"><input id="intNoCase" type="checkbox"' + (comp.noPendingLegalCase ? ' checked' : '') + ' class="mt-0.5" /><span class="text-xs text-ink">I declare that I have zero pending criminal, legal, or disciplinary proceedings and all submitted documents are authentic.</span></label>' +
                    '<label class="flex items-start gap-2.5 p-4 rounded-xl bg-canvas border border-line cursor-pointer"><input id="intBgvConsent" type="checkbox"' + (comp.bgvConsent ? ' checked' : '') + ' class="mt-0.5" /><span class="text-xs text-ink">I authorize Vforever and its verification partners to conduct academic, identity, and reference background checks.</span></label>' +
                    '<div class="flex justify-end"><button type="button" id="saveIntBtn" class="px-5 py-2 rounded-lg brand-grad text-xs font-semibold cursor-pointer">Save Integrity Declaration</button></div>' +
                '</div>';
        } else if (sub === 'exams') {
            var examList = Array.isArray(b.examDates) ? b.examDates : [];
            subHtml =
                '<div class="space-y-3">' +
                    '<div class="grid grid-cols-1 sm:grid-cols-12 gap-2">' +
                        '<input id="exDateInp" type="date" class="sm:col-span-3 bg-canvas border border-line rounded-lg px-2.5 py-1.5 text-xs outline-none" />' +
                        '<input id="exSubjInp" type="text" placeholder="Exam Subject / Paper Name" class="sm:col-span-5 bg-canvas border border-line rounded-lg px-2.5 py-1.5 text-xs outline-none" />' +
                        '<select id="exModeInp" class="sm:col-span-2 bg-canvas border border-line rounded-lg px-2 py-1.5 text-xs outline-none"><option value="Offline">Offline</option><option value="Online">Online</option><option value="Viva">Viva</option></select>' +
                        '<button type="button" id="addExamBtn" class="sm:col-span-2 py-1.5 px-3 rounded-lg brand-grad text-xs font-semibold cursor-pointer">Add Exam</button>' +
                    '</div>' +
                    (examList.length ? '<div class="divide-y divide-line border border-line rounded-xl overflow-hidden">' + examList.map(function (ex, xi) {
                        return '<div class="p-3 bg-canvas flex items-center justify-between gap-2 text-xs"><div><strong class="text-ink">' + escapeHtml(ex.date) + '</strong> &middot; ' + escapeHtml(ex.subject) + ' <span class="text-muted">(' + escapeHtml(ex.mode) + ')</span></div><button type="button" data-del-ex="' + xi + '" class="del-exam-btn text-red-600 text-[11px] cursor-pointer">Remove</button></div>';
                    }).join('') + '</div>' : '<div class="p-4 text-center text-xs text-muted border border-line rounded-xl bg-canvas">No upcoming exam dates added.</div>') +
                '</div>';
        } else {
            var acc6 = getStageAccess(e, 's6_quiz');
            if (!acc6.allowed) {
                subHtml = '<div class="p-6 text-center text-xs text-muted">' + escapeHtml(acc6.reason) + '</div>';
            } else if (sub === 'exams') {
            var examList = Array.isArray(b.examDates) ? b.examDates : [];
            subHtml =
                '<div class="space-y-3">' +
                    '<div class="grid grid-cols-1 sm:grid-cols-12 gap-2">' +
                        '<input id="exDateInp" type="date" class="sm:col-span-3 bg-canvas border border-line rounded-lg px-2.5 py-1.5 text-xs outline-none" />' +
                        '<input id="exSubjInp" type="text" placeholder="Exam Subject / Paper Name" class="sm:col-span-5 bg-canvas border border-line rounded-lg px-2.5 py-1.5 text-xs outline-none" />' +
                        '<select id="exModeInp" class="sm:col-span-2 bg-canvas border border-line rounded-lg px-2 py-1.5 text-xs outline-none"><option value="Offline">Offline</option><option value="Online">Online</option><option value="Viva">Viva</option></select>' +
                        '<button type="button" id="addExamBtn" class="sm:col-span-2 py-1.5 px-3 rounded-lg brand-grad text-xs font-semibold cursor-pointer">Add Exam</button>' +
                    '</div>' +
                    (examList.length ? '<div class="divide-y divide-line border border-line rounded-xl overflow-hidden">' + examList.map(function (ex, xi) {
                        return '<div class="p-3 bg-canvas flex items-center justify-between gap-2 text-xs"><div><strong class="text-ink">' + escapeHtml(ex.date) + '</strong> &middot; ' + escapeHtml(ex.subject) + ' <span class="text-muted">(' + escapeHtml(ex.mode) + ')</span></div><button type="button" data-del-ex="' + xi + '" class="del-exam-btn text-red-600 text-[11px] cursor-pointer">Remove</button></div>';
                    }).join('') + '</div>' : '<div class="p-4 text-center text-xs text-muted border border-line rounded-xl bg-canvas">No upcoming exam dates added.</div>') +
                '</div>';
        } else {
                subHtml =
                    '<div class="space-y-4">' +
                        '<div class="flex items-center justify-between text-xs"><span class="font-semibold text-ink">Mandatory 100% Pass Assessment (' + quiz.length + ' Questions)</span>' +
                        (comp.quizPassed ? '<span class="px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 border border-emerald-500/30 font-semibold">Passed ' + comp.quizScore + '/' + comp.quizTotal + '</span>' : '<span class="text-muted">Score 100% to clear Stage 06</span>') +
                        '</div>' +
                        quiz.map(function (q, qi) {
                            return '<div class="p-4 rounded-xl bg-canvas border border-line space-y-2">' +
                                '<div class="text-xs font-semibold text-ink">' + (qi + 1) + '. ' + escapeHtml(q.q) + '</div>' +
                                '<div class="space-y-1.5">' +
                                    q.opts.map(function (opt, oi) {
                                        return '<label class="flex items-center gap-2 text-xs text-ink cursor-pointer"><input type="radio" name="eq-' + escapeHtml(q.id) + '" value="' + oi + '"' + (Number(quizAnswers[q.id]) === oi ? ' checked' : '') + ' class="emp-quiz-opt" data-qid="' + escapeHtml(q.id) + '" /><span>' + escapeHtml(opt) + '</span></label>';
                                    }).join('') +
                                '</div>' +
                            '</div>';
                        }).join('') +
                        '<div class="flex justify-end"><button type="button" id="submitQuizBtn" class="px-5 py-2 rounded-lg brand-grad text-xs font-semibold cursor-pointer">Submit Compliance Quiz</button></div>' +
                    '</div>';
            }
        }

        el.innerHTML =
            '<div class="space-y-5 anim-enter">' +
                '<div class="e-card p-5 flex flex-wrap items-center justify-between gap-3">' +
                    '<div><h1 class="text-base font-bold text-ink">Stages 05 &amp; 06 — Compliance, Legal &amp; Policy Quiz</h1></div>' +
                    '<div class="flex gap-2"><span class="text-[10px] font-semibold px-2.5 py-0.5 rounded-full border ' + getStageBadgeClass(st5.status) + '">Legal: ' + escapeHtml(st5.status) + '</span><span class="text-[10px] font-semibold px-2.5 py-0.5 rounded-full border ' + getStageBadgeClass(st6.status) + '">Quiz: ' + escapeHtml(st6.status) + '</span></div>' +
                '</div>' +
                '<div class="e-card p-5 space-y-4">' +
                    '<div class="flex flex-wrap gap-1.5 border-b border-line pb-3">' +
                        [{ id: 'legal', label: '7 Legal Clauses' }, { id: 'integrity', label: 'Integrity Consent' }, { id: 'quiz', label: 'Policy Quiz (100%)' }].map(function (t) {
                            return '<button type="button" data-csub="' + t.id + '" class="comp-sub-btn px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer border ' + (sub === t.id ? 'bg-[var(--brand)] text-white border-[var(--brand)]' : 'bg-[#1A1E2B] text-[#94A3B8] border-white/10 hover:bg-[#23283A] hover:text-white') + '">' + t.label + '</button>';
                        }).join('') +
                    '</div>' +
                    subHtml +
                '</div>' +
            '</div>';

        el.querySelectorAll('.comp-sub-btn').forEach(function (b) {
            b.addEventListener('click', function () { subTabs.compliance = b.getAttribute('data-csub'); renderComplianceTab(el); });
        });

        var subLegal = document.getElementById('submitLegalBtn');
        if (subLegal) {
            subLegal.addEventListener('click', function () {
                var nextSigned = {};
                var allChecked = true;
                el.querySelectorAll('.clause-chk').forEach(function (chk) {
                    nextSigned[chk.getAttribute('data-cl-id')] = chk.checked;
                    if (!chk.checked) allChecked = false;
                });
                var sig = document.getElementById('legalSigInp').value.trim();
                if (!allChecked || !sig) return showToast('Accept all 7 clauses and enter your legal signature.');
                var next = Object.assign({}, comp, { signedClauses: nextSigned, legalSignature: sig, signedAt: new Date().toISOString() });
                saveEmployee({ complianceData: next, submitStage: 's5_legal', activityAction: 'Signed 7 Legal & NDA Clauses', activityDetail: 'Signature: ' + sig }, 'Legal clauses signed & submitted.');
            });
        }

        var saveInt = document.getElementById('saveIntBtn');
        if (saveInt) {
            saveInt.addEventListener('click', function () {
                var c1 = document.getElementById('intNoCase').checked;
                var c2 = document.getElementById('intBgvConsent').checked;
                if (!c1 || !c2) return showToast('Both integrity declarations are mandatory.');
                var next = Object.assign({}, comp, { noPendingLegalCase: c1, bgvConsent: c2 });
                saveEmployee({ complianceData: next, activityAction: 'Saved Integrity Consent' }, 'Integrity declaration saved.');
            });
        }

        el.querySelectorAll('.emp-quiz-opt').forEach(function (r) {
            r.addEventListener('change', function () { quizAnswers[r.getAttribute('data-qid')] = Number(r.value); });
        });

        var subQuiz = document.getElementById('submitQuizBtn');
        if (subQuiz) {
            subQuiz.addEventListener('click', async function () {
                try {
                    var res = await apiJson('/api/emp/quiz/' + encodeURIComponent(activeEmpId), {
                        method: 'POST',
                        body: JSON.stringify({ answers: quizAnswers })
                    });
                    if (res && res.employee) empData = res.employee;
                    await refreshMe(false);
                    renderActiveTab();
                    if (res.passed) { playUiSound('book'); showToast('Passed 100%! Stage 06 cleared.'); }
                    else { playUiSound('error'); showToast('Score ' + res.correct + '/' + res.total + '. 100% required — retry.'); }
                } catch (err) { showToast(err.message || 'Quiz error'); }
            });
        }
    }

    /* ---------------- TAB 6: IT & SECURITY AUDIT (STAGES 07 & 08) ---------------- */
    function renderItTab(el) {
        var e = empData;
        var acc7 = getStageAccess(e, 's7_hardware');
        if (!acc7.allowed) { el.innerHTML = renderLockedGate('07', 'Hardware & InfoSec Audit', acc7.reason); return; }
        var st7 = (e.stageStatuses && e.stageStatuses.s7_hardware) || { status: 'pending' };
        var st8 = (e.stageStatuses && e.stageStatuses.s8_infosec) || { status: 'pending' };
        var it = e.itAuditData || {};
        var sub = subTabs.it || 'hardware';

        var subHtml = '';
        if (sub === 'hardware') {
            subHtml =
                '<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">' +
                    '<div><label class="block text-xs font-medium text-ink mb-1">Laptop Brand &amp; Model</label><input id="itLaptop" type="text" value="' + escapeHtml(it.laptopModel || '') + '" class="w-full bg-canvas border border-line rounded-lg px-3 py-2 text-xs outline-none" /></div>' +
                    '<div><label class="block text-xs font-medium text-ink mb-1">Processor &amp; RAM (GB)</label><input id="itCpuRam" type="text" value="' + escapeHtml(it.cpuRam || '') + '" placeholder="i5 12th Gen / 16GB" class="w-full bg-canvas border border-line rounded-lg px-3 py-2 text-xs outline-none" /></div>' +
                    '<div><label class="block text-xs font-medium text-ink mb-1">OS Version &amp; Storage</label><input id="itOs" type="text" value="' + escapeHtml(it.osStorage || '') + '" placeholder="Windows 11 / 512GB SSD" class="w-full bg-canvas border border-line rounded-lg px-3 py-2 text-xs outline-none" /></div>' +
                    '<div><label class="block text-xs font-medium text-ink mb-1">Broadband Provider &amp; Speed (Mbps)</label><input id="itNet" type="text" value="' + escapeHtml(it.broadband || '') + '" placeholder="JioFiber 100 Mbps" class="w-full bg-canvas border border-line rounded-lg px-3 py-2 text-xs outline-none" /></div>' +
                    '<div><label class="block text-xs font-medium text-ink mb-1">Speedtest Screenshot URL</label><input id="itSpeedUrl" type="url" value="' + escapeHtml(it.speedtestUrl || '') + '" class="w-full bg-canvas border border-line rounded-lg px-3 py-2 text-xs outline-none" /></div>' +
                    '<div><label class="block text-xs font-medium text-ink mb-1">Power Backup &amp; Desk Photo URL</label><input id="itDeskUrl" type="url" value="' + escapeHtml(it.deskPhotoUrl || '') + '" class="w-full bg-canvas border border-line rounded-lg px-3 py-2 text-xs outline-none" /></div>' +
                '</div>';
        } else {
            subHtml =
                '<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">' +
                    '<div><label class="block text-xs font-medium text-ink mb-1">GitHub Username</label><input id="itGhUser" type="text" value="' + escapeHtml(it.githubUser || e.github || '') + '" class="w-full bg-canvas border border-line rounded-lg px-3 py-2 text-xs outline-none" /></div>' +
                    '<div><label class="block text-xs font-medium text-ink mb-1">SSH Public Key Fingerprint</label><input id="itSsh" type="text" value="' + escapeHtml(it.sshFingerprint || '') + '" class="w-full bg-canvas border border-line rounded-lg px-3 py-2 text-xs font-mono outline-none" /></div>' +
                    '<label class="flex items-center gap-2 p-3 rounded-lg bg-canvas border border-line text-xs text-ink cursor-pointer"><input id="it2fa" type="checkbox"' + (it.github2fa ? ' checked' : '') + ' /><span>GitHub 2FA Enabled</span></label>' +
                    '<label class="flex items-center gap-2 p-3 rounded-lg bg-canvas border border-line text-xs text-ink cursor-pointer"><input id="itEnc" type="checkbox"' + (it.diskEncrypted ? ' checked' : '') + ' /><span>OS Disk Encryption &amp; Antivirus Active</span></label>' +
                '</div>';
        }

        el.innerHTML =
            '<div class="space-y-5 anim-enter">' +
                '<div class="e-card p-5 flex flex-wrap items-center justify-between gap-3">' +
                    '<div><h1 class="text-base font-bold text-ink">Stages 07 &amp; 08 — IT, Hardware &amp; InfoSec Audit</h1></div>' +
                    '<div class="flex gap-2"><span class="text-[10px] font-semibold px-2.5 py-0.5 rounded-full border ' + getStageBadgeClass(st7.status) + '">Hardware: ' + escapeHtml(st7.status) + '</span><span class="text-[10px] font-semibold px-2.5 py-0.5 rounded-full border ' + getStageBadgeClass(st8.status) + '">InfoSec: ' + escapeHtml(st8.status) + '</span></div>' +
                '</div>' +
                '<div class="e-card p-5 space-y-4">' +
                    '<div class="flex flex-wrap gap-1.5 border-b border-line pb-3">' +
                        [{ id: 'hardware', label: 'Hardware & Network' }, { id: 'infosec', label: 'InfoSec & GitHub' }].map(function (t) {
                            return '<button type="button" data-isub="' + t.id + '" class="it-sub-btn px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer border ' + (sub === t.id ? 'bg-[var(--brand)] text-white border-[var(--brand)]' : 'bg-[#1A1E2B] text-[#94A3B8] border-white/10 hover:bg-[#23283A] hover:text-white') + '">' + t.label + '</button>';
                        }).join('') +
                    '</div>' +
                    subHtml +
                    '<div class="flex justify-end"><button type="button" id="saveItBtn" class="px-5 py-2 rounded-lg brand-grad text-xs font-semibold cursor-pointer">' + (sub === 'hardware' ? 'Submit Hardware Audit (Stage 07)' : 'Submit InfoSec Audit (Stage 08)') + '</button></div>' +
                '</div>' +
            '</div>';

        el.querySelectorAll('.it-sub-btn').forEach(function (b) {
            b.addEventListener('click', function () { subTabs.it = b.getAttribute('data-isub'); renderItTab(el); });
        });

        document.getElementById('saveItBtn').addEventListener('click', function () {
            var next = Object.assign({}, it);
            var stKey = sub === 'hardware' ? 's7_hardware' : 's8_infosec';
            if (sub === 'hardware') {
                next.laptopModel = document.getElementById('itLaptop').value.trim();
                next.cpuRam = document.getElementById('itCpuRam').value.trim();
                next.osStorage = document.getElementById('itOs').value.trim();
                next.broadband = document.getElementById('itNet').value.trim();
                next.speedtestUrl = document.getElementById('itSpeedUrl').value.trim();
                next.deskPhotoUrl = document.getElementById('itDeskUrl').value.trim();
            } else {
                next.githubUser = document.getElementById('itGhUser').value.trim();
                next.sshFingerprint = document.getElementById('itSsh').value.trim();
                next.github2fa = document.getElementById('it2fa').checked;
                next.diskEncrypted = document.getElementById('itEnc').checked;
            }
            saveEmployee({ itAuditData: next, submitStage: stKey, activityAction: 'Submitted ' + stKey }, 'IT Audit submitted.');
        });
    }

    /* ---------------- TAB 7: PRE-JOINING TASKS (STAGE 09) ---------------- */
    function renderTasksTab(el) {
        var e = empData;
        var acc = getStageAccess(e, 's9_tasks');
        if (!acc.allowed) { el.innerHTML = renderLockedGate('09', 'Pre-Joining Mandatory Tasks', acc.reason); return; }
        var st = (e.stageStatuses && e.stageStatuses.s9_tasks) || { status: 'pending' };
        var tasks = Array.isArray(e.tasksData) ? e.tasksData : [];

        el.innerHTML =
            '<div class="space-y-5 anim-enter">' +
                '<div class="e-card p-5 flex flex-wrap items-center justify-between gap-3">' +
                    '<h1 class="text-base font-bold text-ink">Stage 09 — Pre-Joining Mandatory Tasks</h1>' +
                    '<span class="text-[10px] font-semibold px-2.5 py-0.5 rounded-full border ' + getStageBadgeClass(st.status) + '">' + escapeHtml(st.status) + '</span>' +
                '</div>' +
                '<div class="space-y-3">' +
                    tasks.map(function (tk, i) {
                        return '<div class="e-card p-5 space-y-3">' +
                            '<div class="flex items-start justify-between gap-2"><div><div class="text-sm font-semibold text-ink">' + escapeHtml(tk.title) + '</div><p class="text-xs text-muted mt-0.5">' + escapeHtml(tk.description) + '</p></div><span class="text-[10px] font-semibold px-2.5 py-0.5 rounded-full border ' + getStageBadgeClass(tk.status) + '">' + escapeHtml(tk.status) + '</span></div>' +
                            (tk.adminNote ? '<div class="text-xs text-amber-600">Review Note: ' + escapeHtml(tk.adminNote) + '</div>' : '') +
                            '<div class="grid grid-cols-1 sm:grid-cols-12 gap-2">' +
                                '<input id="tkUrl-' + i + '" type="url" value="' + escapeHtml(tk.proofUrl || '') + '" placeholder="Proof / GitHub / Loom URL..." class="sm:col-span-5 bg-canvas border border-line rounded-lg px-3 py-2 text-xs outline-none" />' +
                                '<input id="tkNote-' + i + '" type="text" value="' + escapeHtml(tk.note || '') + '" placeholder="Submission note..." class="sm:col-span-5 bg-canvas border border-line rounded-lg px-3 py-2 text-xs outline-none" />' +
                                '<button type="button" data-tk-idx="' + i + '" class="emp-task-sub-btn sm:col-span-2 py-2 px-3 rounded-lg brand-grad text-xs font-semibold cursor-pointer">Submit</button>' +
                            '</div>' +
                        '</div>';
                    }).join('') +
                '</div>' +
            '</div>';

        el.querySelectorAll('.emp-task-sub-btn').forEach(function (btn) {
            btn.addEventListener('click', function () {
                var i = Number(btn.getAttribute('data-tk-idx'));
                var url = document.getElementById('tkUrl-' + i).value.trim();
                var note = document.getElementById('tkNote-' + i).value.trim();
                if (!url && !note) return showToast('Enter proof URL or note.');
                var nextTasks = tasks.map(function (t, idx) {
                    if (idx !== i) return t;
                    return Object.assign({}, t, { proofUrl: url, note: note, status: 'submitted' });
                });
                saveEmployee({ tasksData: nextTasks, submitStage: 's9_tasks', activityAction: 'Submitted Task: ' + tasks[i].title }, 'Task proof submitted.');
            });
        });
    }

    /* ---------------- TAB 8: ORIENTATION (STAGE 10) ---------------- */
    function renderOrientationTab(el) {
        var e = empData;
        var acc = getStageAccess(e, 's10_orientation');
        if (!acc.allowed) { el.innerHTML = renderLockedGate('10', 'Orientation & Induction Call', acc.reason); return; }
        var or = e.orientationData || { status: 'none' };
        var isConf = or.status === 'confirmed' || or.status === 'rescheduled';
        var canPick = !or.status || or.status === 'none' || or.status === 'cancelled' || or.status === 'reschedule_requested';
        var meetHref = normalizeUrl(or.meetingLink);

        var mNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
        var fd = new Date(calState.year, calState.month, 1).getDay();
        var dim = new Date(calState.year, calState.month + 1, 0).getDate();
        var cells = '';
        for (var b = 0; b < fd; b++) cells += '<div></div>';
        for (var d = 1; d <= dim; d++) {
            var iso = calState.year + '-' + pad2(calState.month + 1) + '-' + pad2(d);
            cells += '<button type="button" data-odate="' + iso + '" class="ocal-day h-9 rounded-lg text-xs font-medium cursor-pointer ' + (iso === orientDate ? 'bg-ink text-white font-semibold' : 'hover:bg-canvas text-ink') + '">' + d + '</button>';
        }
        var times = ['10:00 AM', '11:00 AM', '12:30 PM', '03:00 PM', '04:30 PM', '06:00 PM'];

        el.innerHTML =
            '<div class="space-y-5 anim-enter">' +
                '<div class="e-card p-5 flex flex-wrap items-center justify-between gap-3">' +
                    '<h1 class="text-base font-bold text-ink">Stage 10 — Orientation &amp; Induction Call</h1>' +
                    '<span class="text-[10px] font-semibold px-2.5 py-0.5 rounded-full border ' + getStageBadgeClass(or.status || 'pending') + '">' + escapeHtml((or.status || 'pending').replace('_', ' ')) + '</span>' +
                '</div>' +

                (or.status && or.status !== 'none'
                    ? '<div class="e-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ' + (isConf ? 'border-emerald-500/40 bg-emerald-500/5' : 'border-amber-500/40 bg-amber-500/5') + '">' +
                          '<div><div class="text-xs font-semibold uppercase text-ink">' + escapeHtml(or.status.replace('_', ' ')) + '</div><div class="text-base font-bold text-ink mt-1">' + escapeHtml(or.scheduledDate) + ' &middot; ' + escapeHtml(or.scheduledTime) + ' IST</div>' + (or.adminNote ? '<div class="text-xs text-muted mt-1">' + escapeHtml(or.adminNote) + '</div>' : '') + '</div>' +
                          (isConf && meetHref ? '<button type="button" id="empJoinOrientBtn" data-url="' + escapeHtml(meetHref) + '" class="px-4 py-2 rounded-lg brand-grad text-xs font-semibold cursor-pointer">Join Meet &rarr;</button>' : '') +
                      '</div>'
                    : '') +

                (canPick
                    ? '<div class="e-card p-5 space-y-4">' +
                          '<div class="flex flex-wrap items-center justify-between gap-2"><div class="text-sm font-semibold text-ink">Select Orientation Date &amp; Time</div><button type="button" id="empReqOrientBtn" class="px-5 py-2 rounded-lg brand-grad text-xs font-semibold cursor-pointer">Request Orientation</button></div>' +
                          '<div class="grid grid-cols-1 md:grid-cols-2 gap-4">' +
                              '<div class="p-4 rounded-xl border border-line bg-surface space-y-3">' +
                                  '<div class="flex items-center justify-between"><span class="text-xs font-semibold">' + mNames[calState.month] + ' ' + calState.year + '</span><div class="flex gap-1"><button type="button" id="calPrev" class="px-2 py-1 rounded border border-line text-xs cursor-pointer">&lsaquo;</button><button type="button" id="calNext" class="px-2 py-1 rounded border border-line text-xs cursor-pointer">&rsaquo;</button></div></div>' +
                                  '<div class="grid grid-cols-7 gap-1 text-center text-[10px] text-muted"><div>Su</div><div>Mo</div><div>Tu</div><div>We</div><div>Th</div><div>Fr</div><div>Sa</div></div>' +
                                  '<div class="grid grid-cols-7 gap-1">' + cells + '</div>' +
                              '</div>' +
                              '<div class="p-4 rounded-xl border border-line bg-surface space-y-3">' +
                                  '<div class="text-xs font-semibold text-ink">Select Time (IST): <span class="tabular-nums">' + escapeHtml(orientTime) + '</span></div>' +
                                  '<div class="grid grid-cols-2 gap-2">' +
                                      times.map(function (t) {
                                          return '<button type="button" data-otime="' + t + '" class="otime-btn py-2.5 rounded-lg border text-xs font-medium cursor-pointer ' + (t === orientTime ? 'bg-ink text-white border-ink' : 'bg-canvas border-line text-ink') + '">' + t + '</button>';
                                      }).join('') +
                                  '</div>' +
                              '</div>' +
                          '</div>' +
                      '</div>'
                    : '') +
            '</div>';

        var jm = document.getElementById('empJoinOrientBtn');
        if (jm) jm.addEventListener('click', function () { playUiSound('book'); window.open(jm.getAttribute('data-url'), '_blank', 'noopener,noreferrer'); });

        var cp = document.getElementById('calPrev');
        if (cp) cp.addEventListener('click', function () { calState.month--; if (calState.month < 0) { calState.month = 11; calState.year--; } renderOrientationTab(el); });
        var cn = document.getElementById('calNext');
        if (cn) cn.addEventListener('click', function () { calState.month++; if (calState.month > 11) { calState.month = 0; calState.year++; } renderOrientationTab(el); });
        el.querySelectorAll('.ocal-day').forEach(function (b) { b.addEventListener('click', function () { orientDate = b.getAttribute('data-odate'); renderOrientationTab(el); }); });
        el.querySelectorAll('.otime-btn').forEach(function (b) { b.addEventListener('click', function () { orientTime = b.getAttribute('data-otime'); renderOrientationTab(el); }); });

        var reqBtn = document.getElementById('empReqOrientBtn');
        if (reqBtn) {
            reqBtn.addEventListener('click', async function () {
                try {
                    await apiJson('/api/emp/orientation/request', { method: 'POST', body: JSON.stringify({ empId: activeEmpId, scheduledDate: orientDate, scheduledTime: orientTime }) });
                    await refreshMe(false);
                    renderActiveTab();
                    playUiSound('book');
                    showToast('Orientation requested.');
                } catch (err) { showToast(err.message || 'Failed.'); }
            });
        }
    }

    /* ---------------- TAB 9: FINAL OFFER & ACCEPTANCE (STAGE 12) ---------------- */
    function renderOfferTab(el) {
        var e = empData;
        var acc = getStageAccess(e, 's12_offer');
        if (!acc.allowed) { el.innerHTML = renderLockedGate('12', 'Final Offer Letter & Acceptance', acc.reason); return; }
        var off = e.offerData || {};
        if (!off.issued) {
            el.innerHTML = renderLockedGate('12', 'Final Offer Letter', 'All prerequisites cleared. Awaiting Final Offer issuance from People Operations.');
            return;
        }
        var offerUrl = normalizeUrl(off.offerLetterUrl);

        el.innerHTML =
            '<div class="space-y-5 anim-enter max-w-3xl">' +
                '<div class="e-card p-6 border-t-[3px] border-t-[var(--brand)] space-y-4">' +
                    '<div class="flex flex-wrap items-center justify-between gap-2"><h1 class="text-lg font-bold text-ink">Stage 12 — Final Offer Letter</h1><span class="text-[10px] font-semibold px-2.5 py-0.5 rounded-full border ' + getStageBadgeClass(off.accepted ? 'verified' : 'submitted') + '">' + (off.accepted ? 'Offer Accepted' : 'Awaiting Acceptance') + '</span></div>' +
                    '<div class="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">' +
                        '<div class="p-3 rounded-lg bg-canvas border border-line"><div class="text-[10px] text-muted">Role</div><div class="font-semibold text-ink mt-0.5">' + escapeHtml(e.role) + '</div></div>' +
                        '<div class="p-3 rounded-lg bg-canvas border border-line"><div class="text-[10px] text-muted">Joining Date</div><div class="font-semibold text-ink mt-0.5">' + escapeHtml(e.joiningDate) + '</div></div>' +
                        '<div class="p-3 rounded-lg bg-canvas border border-line"><div class="text-[10px] text-muted">Compensation</div><div class="font-semibold text-ink mt-0.5">' + escapeHtml(e.compensation) + '</div></div>' +
                        '<div class="p-3 rounded-lg bg-canvas border border-line"><div class="text-[10px] text-muted">Probation / Notice</div><div class="font-semibold text-ink mt-0.5">' + escapeHtml(e.probationPeriod + ' / ' + e.noticePeriod) + '</div></div>' +
                    '</div>' +
                    (offerUrl ? '<div><button type="button" id="openOfferPdfBtn" data-url="' + escapeHtml(offerUrl) + '" class="px-4 py-2 rounded-lg bg-canvas hover:bg-surface hover:border-[var(--brand)]/40 border border-line text-xs font-semibold text-ink cursor-pointer">View / Download Offer Letter &rarr;</button></div>' : '') +
                    (off.accepted
                        ? '<div class="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-700 font-medium">Digitally Accepted by ' + escapeHtml(off.signature || e.fullName) + '</div>'
                        : '<div class="space-y-3 pt-3 border-t border-line">' +
                              '<label class="flex items-start gap-2 text-xs text-ink cursor-pointer"><input id="offerAcceptChk" type="checkbox" class="mt-0.5" /><span>I have reviewed and accept all terms of the Final Offer Letter.</span></label>' +
                              '<div class="grid grid-cols-1 sm:grid-cols-12 gap-2.5"><input id="offerSigInp" type="text" placeholder="Type Full Legal Name to Accept..." class="sm:col-span-8 bg-canvas border border-line rounded-lg px-3 py-2 text-xs outline-none" /><button type="button" id="acceptOfferBtn" class="sm:col-span-4 py-2 px-4 rounded-lg brand-grad text-xs font-semibold cursor-pointer">Accept Final Offer</button></div>' +
                          '</div>') +
                '</div>' +
            '</div>';

        var pdfBtn = document.getElementById('openOfferPdfBtn');
        if (pdfBtn) pdfBtn.addEventListener('click', function () { window.open(pdfBtn.getAttribute('data-url'), '_blank', 'noopener,noreferrer'); });

        var accBtn = document.getElementById('acceptOfferBtn');
        if (accBtn) {
            accBtn.addEventListener('click', function () {
                if (!document.getElementById('offerAcceptChk').checked) return showToast('Check the acceptance box.');
                var sig = document.getElementById('offerSigInp').value.trim();
                if (!sig) return showToast('Enter your legal signature.');
                var nextOffer = Object.assign({}, off, { accepted: true, signature: sig, acceptedAt: new Date().toISOString() });
                saveEmployee({ offerData: nextOffer, submitStage: 's12_offer', activityAction: 'Accepted Final Offer', activityDetail: 'Signature: ' + sig }, 'Final Offer accepted!');
            });
        }
    }

    /* ---------------- TAB 10: HELP DESK ---------------- */
    function renderSupportTab(el) {
        var ticketsHtml = empTickets.length
            ? empTickets.map(function (t) {
                var canReply = t.status === 'open' || t.status === 'in_progress';
                var msgs = Array.isArray(t.messages) ? t.messages : [];
                return '<div class="e-card p-4 space-y-2.5">' +
                    '<div class="flex items-center justify-between gap-2"><span class="text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full border border-line bg-canvas">' + escapeHtml(t.type) + '</span><span class="text-[10px] font-semibold px-2 py-0.5 rounded-full border ' + getStageBadgeClass(t.status) + '">' + escapeHtml(t.status.replace('_', ' ')) + '</span></div>' +
                    '<div class="text-xs font-semibold text-ink">' + escapeHtml(t.subject) + '</div>' +
                    '<p class="text-xs text-muted whitespace-pre-wrap">' + escapeHtml(t.message) + '</p>' +
                    (msgs.length ? '<div class="space-y-1.5 pt-2 border-t border-line">' + msgs.map(function (m) {
                        var isAdm = m.senderRole === 'admin';
                        return '<div class="p-2.5 rounded-lg border text-xs ' + (isAdm ? 'bg-emerald-500/5 border-emerald-500/30' : 'bg-canvas border-line') + '"><div class="text-[10px] font-semibold ' + (isAdm ? 'text-emerald-600' : 'text-ink') + '">' + escapeHtml(m.senderName) + '</div><div class="mt-0.5 text-ink">' + escapeHtml(m.message) + '</div></div>';
                    }).join('') + '</div>' : '') +
                    (canReply ? '<div class="flex gap-2 pt-1"><input id="etRep-' + t.id + '" type="text" placeholder="Reply..." class="flex-1 bg-canvas border border-line rounded-lg px-3 py-1.5 text-xs outline-none" /><button type="button" data-etid="' + t.id + '" class="emp-rep-btn px-3.5 py-1.5 rounded-lg brand-grad text-xs font-semibold cursor-pointer">Send</button></div>' : '') +
                '</div>';
            }).join('')
            : '<div class="e-card p-6 text-center text-xs text-muted">No support tickets yet.</div>';

        el.innerHTML =
            '<div class="grid grid-cols-1 lg:grid-cols-12 gap-5 anim-enter">' +
                '<div class="lg:col-span-5 e-card p-5 space-y-3 h-fit">' +
                    '<h2 class="text-sm font-bold text-ink">HR &amp; IT Help Desk</h2>' +
                    '<select id="etType" class="w-full bg-canvas border border-line rounded-lg px-3 py-2 text-xs outline-none"><option value="query">Query</option><option value="complaint">Complaint</option></select>' +
                    '<input id="etSubj" type="text" placeholder="Subject..." class="w-full bg-canvas border border-line rounded-lg px-3 py-2 text-xs outline-none" />' +
                    '<textarea id="etMsg" rows="3" placeholder="Describe your issue..." class="w-full bg-canvas border border-line rounded-lg p-3 text-xs outline-none"></textarea>' +
                    '<button type="button" id="etSubmitBtn" class="w-full py-2.5 rounded-lg brand-grad text-xs font-semibold cursor-pointer">Submit Ticket</button>' +
                '</div>' +
                '<div class="lg:col-span-7 space-y-3">' + ticketsHtml + '</div>' +
            '</div>';

        document.getElementById('etSubmitBtn').addEventListener('click', async function () {
            var type = document.getElementById('etType').value;
            var subject = document.getElementById('etSubj').value.trim();
            var message = document.getElementById('etMsg').value.trim();
            if (!subject || !message) return showToast('Enter subject and message.');
            await apiJson('/api/emp/tickets', { method: 'POST', body: JSON.stringify({ empId: activeEmpId, type: type, subject: subject, message: message }) });
            await refreshMe(false);
            renderActiveTab();
            playUiSound('send');
            showToast('Ticket submitted.');
        });

        el.querySelectorAll('.emp-rep-btn').forEach(function (b) {
            b.addEventListener('click', async function () {
                var tid = b.getAttribute('data-etid');
                var msg = document.getElementById('etRep-' + tid).value.trim();
                if (!msg) return;
                await apiJson('/api/emp/tickets/' + tid + '/reply', { method: 'POST', body: JSON.stringify({ empId: activeEmpId, message: msg }) });
                await refreshMe(false);
                renderActiveTab();
                playUiSound('send');
                showToast('Reply sent.');
            });
        });
    }

    /* ---------------- AUTH & BOOT ---------------- */
    async function enterWorkspace(emp) {
        activeEmpId = emp.empId;
        empData = emp;
        try {
            var prev = JSON.parse(localStorage.getItem(SESSION_KEY) || '{}');
            var loginAt = prev.empId === emp.empId && prev.loginAt ? prev.loginAt : Date.now();
            localStorage.setItem(SESSION_KEY, JSON.stringify({ empId: emp.empId, loginAt: loginAt }));
        } catch (e) {}
        document.getElementById('empLoginScreen').style.display = 'none';
        document.getElementById('empAppShell').style.display = 'flex';
        await refreshMe(false);
        if (!activeEmpId) return;
        switchTab('overview');
        if (syncTimer) clearInterval(syncTimer);
        syncTimer = setInterval(function () { refreshMe(true); }, 12000);
    }

    function signOut() {
        activeEmpId = null;
        empData = null;
        if (syncTimer) clearInterval(syncTimer);
        if (_countdownTimer) { clearInterval(_countdownTimer); _countdownTimer = null; }
        try { localStorage.removeItem(SESSION_KEY); } catch (e) {}
        document.getElementById('empAppShell').style.display = 'none';
        document.getElementById('empLoginScreen').style.display = 'flex';
    }

    async function handleLogin() {
        var empId = document.getElementById('empIdInput').value.trim();
        var pwd = document.getElementById('empPassInput').value.trim();
        var errBox = document.getElementById('empLoginErrorBox');
        var errMsg = document.getElementById('empLoginErrorMsg');
        if (!empId || !pwd) {
            errBox.style.display = 'block';
            errMsg.textContent = 'Enter both Employee ID and Password.';
            playUiSound('error');
            return;
        }
        errBox.style.display = 'none';
        try {
            var res = await apiJson('/api/emp/login', { method: 'POST', body: JSON.stringify({ empId: empId, password: pwd }) });
            if (res.role === 'admin' && res.token) {
                try { localStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify({ role: 'admin', token: res.token })); } catch (e) {}
                window.location.href = '/hiring';
                return;
            }
            if (res.role === 'employee' && res.employee) {
                playUiSound('login');
                await enterWorkspace(res.employee);
            }
        } catch (err) {
            errBox.style.display = 'block';
            errMsg.textContent = err.message || 'Sign-in failed.';
            playUiSound('error');
        }
    }

    async function boot() {
        initTheme();
        initCustomCursor();
        await loadConfig();

        document.getElementById('empTogglePwdBtn').addEventListener('click', function () {
            var inp = document.getElementById('empPassInput');
            var show = inp.type === 'password';
            inp.type = show ? 'text' : 'password';
            this.textContent = show ? 'Hide' : 'Show';
        });
        document.getElementById('empSignInBtn').addEventListener('click', handleLogin);
        document.getElementById('empIdInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') handleLogin(); });
        document.getElementById('empPassInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') handleLogin(); });
        document.getElementById('empSignOutBtn').addEventListener('click', signOut);
        document.getElementById('empMobileSignOutBtn').addEventListener('click', signOut);
        document.getElementById('empManualSyncBtn').addEventListener('click', async function () { await refreshMe(false); renderActiveTab(); playUiSound('save'); showToast('Synced.'); });

        document.querySelectorAll('.emp-nav-btn').forEach(function (b) {
            b.addEventListener('click', function () { switchTab(b.getAttribute('data-etab')); });
        });

        document.addEventListener('click', function (ev) {
            var btn = ev.target && ev.target.closest ? ev.target.closest('button, [role="button"], .emp-jump-btn') : null;
            if (!btn || btn.disabled) return;
            if (btn.classList.contains('emp-nav-btn')) return;
            playUiSound('click');
        });

        var mobSheet = document.getElementById('empMobileSheet');
        var mobMenuBtn = document.getElementById('empMobileMenuBtn');
        var mobSheetClose = document.getElementById('empMobileSheetClose');
        if (mobMenuBtn && mobSheet) {
            mobMenuBtn.addEventListener('click', function () { mobSheet.style.display = 'flex'; });
        }
        if (mobSheetClose && mobSheet) {
            mobSheetClose.addEventListener('click', function () { mobSheet.style.display = 'none'; });
        }
        if (mobSheet) {
            mobSheet.addEventListener('click', function (e) { if (e.target === mobSheet) mobSheet.style.display = 'none'; });
        }
        document.querySelectorAll('.emp-sheet-nav').forEach(function (b) {
            b.addEventListener('click', function () {
                if (mobSheet) mobSheet.style.display = 'none';
                switchTab(b.getAttribute('data-etab'));
            });
        });

        document.getElementById('empForcedSubmitBtn').addEventListener('click', async function () {
            if (!empAlerts.length || !activeEmpId) return;
            var ans = document.getElementById('empForcedAnswer').value.trim();
            if (!ans) return showToast('Please enter your response.');
            await apiJson('/api/emp/alerts/' + empAlerts[0].id + '/respond', { method: 'POST', body: JSON.stringify({ empId: activeEmpId, answer: ans }) });
            empAlerts.shift();
            playUiSound('send');
            showToast('Response submitted.');
            showNextForcedAlert();
        });

        var cmdModal = document.getElementById('empCmdModal');
        var openCmd = function () {
            if (!empData || getAccessState(empData).restricted) return;
            cmdModal.style.display = 'flex';
            var inp = document.getElementById('empCmdInput');
            inp.value = '';
            renderCmd('');
            setTimeout(function () { inp.focus(); }, 30);
        };
        var renderCmd = function (q) {
            var hidden = (empData && empData.accessControls && Array.isArray(empData.accessControls.hiddenTabs)) ? empData.accessControls.hiddenTabs : [];
            var tabs = isEmployeePortalMode(empData)
                ? [
                    { id: 'overview', label: 'Employee Workspace & ERP (Home)' },
                    { id: 'profile', label: 'My Profile & Digital ID' },
                    { id: 'tasks', label: 'My Tasks & Deliverables' }, { id: 'payroll', label: 'Payroll & Bank Details' },
                    { id: 'offer', label: 'Offer Letter & Docs' }, { id: 'support', label: 'HR & IT Help Desk' },
                    { id: 'it', label: 'IT & InfoSec Record' }, { id: 'compliance', label: 'Legal & Policy Record' },
                    { id: 'kyc', label: 'KYC Record (Stage 01)' }, { id: 'bgv', label: 'BGV & Refs Record (Stages 02–03)' },
                    { id: 'orientation', label: 'Orientation Record (Stage 10)' }
                  ]
                : [
                    { id: 'overview', label: 'Overview (12-Stage Pipeline)' }, { id: 'kyc', label: 'Stage 01: Primary KYC' },
                    { id: 'bgv', label: 'Stages 02–03: BGV & References' }, { id: 'payroll', label: 'Stage 04: Payroll & Tax' },
                    { id: 'compliance', label: 'Stages 05–06: Legal & Policy Quiz' }, { id: 'it', label: 'Stages 07–08: IT & InfoSec Audit' },
                    { id: 'tasks', label: 'Stage 09: Pre-Joining Tasks' }, { id: 'orientation', label: 'Stage 10: Orientation Call' },
                    { id: 'offer', label: 'Stage 12: Final Offer Letter' }, { id: 'support', label: 'Help Desk' }
                  ];
            tabs = tabs.filter(function (x) { return hidden.indexOf(x.id) === -1 && (!q || x.label.toLowerCase().indexOf(q.toLowerCase()) !== -1); });
            var list = document.getElementById('empCmdList');
            list.innerHTML = tabs.map(function (t) {
                return '<button type="button" data-cid="' + t.id + '" class="ecmd-item w-full px-4 py-2.5 text-left text-xs font-medium text-ink hover:bg-canvas cursor-pointer">' + t.label + '</button>';
            }).join('');
            list.querySelectorAll('.ecmd-item').forEach(function (b) {
                b.addEventListener('click', function () { cmdModal.style.display = 'none'; switchTab(b.getAttribute('data-cid')); });
            });
        };
        document.getElementById('empCmdBtn').addEventListener('click', openCmd);
        document.getElementById('empCmdCloseBtn').addEventListener('click', function () { cmdModal.style.display = 'none'; });
        document.getElementById('empCmdInput').addEventListener('input', function (e) { renderCmd(e.target.value); });
        document.addEventListener('keydown', function (e) {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openCmd(); }
            if (e.key === 'Escape') cmdModal.style.display = 'none';
        });

        try {
            var raw = localStorage.getItem(SESSION_KEY);
            if (raw) {
                var parsed = JSON.parse(raw);
                if (parsed && parsed.empId) {
                    var res = await apiJson('/api/emp/me/' + encodeURIComponent(parsed.empId));
                    if (res && res.employee) await enterWorkspace(res.employee);
                }
            }
        } catch (e) {}
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();
