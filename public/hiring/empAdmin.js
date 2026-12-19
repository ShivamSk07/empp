(function () {
    'use strict';

    var empAdminOverview = null;
    var empAdminSub = 'list';

    window.renderEmpAdminModule = async function (container, adminToken, apiJson, showToast, escapeHtml, playSound) {
        try {
            empAdminOverview = await apiJson('/api/admin/emp/overview', { headers: { 'x-admin-token': adminToken } });
        } catch (err) {
            container.innerHTML = '<div class="e-card p-6 text-xs text-red-600">Failed to load /emp overview: ' + escapeHtml(err.message) + '</div>';
            return;
        }

        var emps = empAdminOverview.employees || [];
        var alerts = empAdminOverview.empAlerts || [];
        var tickets = empAdminOverview.empTickets || [];
        var logs = empAdminOverview.activityLogs || [];
        var cfg = empAdminOverview.empConfig || {};
        var stageDefs = empAdminOverview.stageDefs || [];

        var subNav =
            '<div class="flex flex-wrap items-center justify-between gap-2">' +
                '<div class="flex flex-wrap gap-1.5 bg-surface border border-line rounded-xl p-1">' +
                    [
                        { id: 'list', label: 'Employees (' + emps.length + ')' },
                        { id: 'alerts', label: 'HR/PM Alerts (' + alerts.length + ')' },
                        { id: 'tickets', label: 'Emp Inbox (' + tickets.length + ')' },
                        { id: 'logs', label: 'Activity Log (' + logs.length + ')' },
                        { id: 'cms', label: '/emp CMS' }
                    ].map(function (t) {
                        var active = empAdminSub === t.id;
                        return '<button type="button" data-eadm-sub="' + t.id + '" class="eadm-sub-btn px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ' + (active ? 'bg-ink text-white' : 'text-muted hover:text-ink') + '">' + t.label + '</button>';
                    }).join('') +
                '</div>' +
            '</div>';

        var body = '';
        if (empAdminSub === 'list') {
            var addHtml =
                '<details class="e-card p-4">' +
                    '<summary class="text-xs font-semibold text-ink cursor-pointer">+ Add New Pre-Joining Employee (/emp)</summary>' +
                    '<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 mt-3 pt-3 border-t border-line">' +
                        '<input id="newEmpId" type="text" placeholder="EMP ID (e.g. EMP122602)" class="bg-canvas border border-line rounded-lg px-2.5 py-1.5 text-xs outline-none" />' +
                        '<input id="newEmpPass" type="text" placeholder="Password" class="bg-canvas border border-line rounded-lg px-2.5 py-1.5 text-xs outline-none" />' +
                        '<input id="newEmpName" type="text" placeholder="Full Name" class="bg-canvas border border-line rounded-lg px-2.5 py-1.5 text-xs outline-none" />' +
                        '<input id="newEmpSrcCid" type="text" placeholder="Fetch from /hiring CID (optional)" class="bg-canvas border border-line rounded-lg px-2.5 py-1.5 text-xs outline-none" />' +
                        '<input id="newEmpRole" type="text" value="Web Developer Intern" placeholder="Role" class="bg-canvas border border-line rounded-lg px-2.5 py-1.5 text-xs outline-none" />' +
                        '<input id="newEmpMgr" type="text" placeholder="Reporting Manager" class="bg-canvas border border-line rounded-lg px-2.5 py-1.5 text-xs outline-none" />' +
                        '<input id="newEmpJoin" type="date" value="2026-12-22" class="bg-canvas border border-line rounded-lg px-2.5 py-1.5 text-xs outline-none" />' +
                        '<button type="button" id="eadmCreateBtn" class="py-1.5 px-4 rounded-lg brand-grad text-xs font-semibold cursor-pointer">Create Employee</button>' +
                    '</div>' +
                '</details>';

            var empCards = emps.map(function (e) {
                var stMap = e.stageStatuses || {};
                var prov = e.itProvisioning || {};
                var orient = e.orientationData || {};
                var def = e.deferralRequest || {};
                var off = e.offerData || {};
                var ac = e.accessControls || {};
                var acBanner = ac.holdBanner || {};
                var acHidden = Array.isArray(ac.hiddenTabs) ? ac.hiddenTabs : [];
                var tasks = Array.isArray(e.tasksData) ? e.tasksData : [];
                var erp = e.erpData || {};
                var erpProj = erp.project || {};
                var erpLeaveBal = erp.leaveBalance || {};
                var erpCross = Array.isArray(erp.crossTeam) ? erp.crossTeam : [];
                var erpKpis = Array.isArray(erp.kpis) ? erp.kpis : [];
                var erpAssets = Array.isArray(erp.assets) ? erp.assets : [];
                var erpAtt = Array.isArray(erp.attendance) ? erp.attendance : [];
                var erpLeaves = Array.isArray(erp.leaves) ? erp.leaves : [];
                var erpTs = Array.isArray(erp.timesheets) ? erp.timesheets : [];
                var doneCount = stageDefs.filter(function (sd) {
                    var s = (stMap[sd.key] && stMap[sd.key].status) || 'pending';
                    return s === 'verified' || s === 'skipped';
                }).length;

                var stagesHtml = stageDefs.map(function (sd) {
                    var cur = stMap[sd.key] || { status: 'pending', locked: false, adminNote: '' };
                    return '<div class="p-2.5 rounded-lg bg-canvas border border-line space-y-1.5">' +
                        '<div class="flex items-center justify-between gap-1"><span class="text-[10px] font-bold text-ink">' + sd.num + '. ' + escapeHtml(sd.title) + '</span>' +
                        '<button type="button" data-nudge-emp="' + escapeHtml(e.empId) + '" data-nudge-stage="' + sd.key + '" data-nudge-title="Action Needed: ' + escapeHtml(sd.title) + '" class="eadm-nudge-btn px-1.5 py-0.5 rounded bg-surface border border-line text-[9px] font-semibold text-ink cursor-pointer">Nudge</button></div>' +
                        '<div class="flex items-center gap-1.5">' +
                            '<select data-emp-id="' + escapeHtml(e.empId) + '" data-st-key="' + sd.key + '" class="eadm-stage-sel flex-1 bg-surface border border-line rounded px-1.5 py-1 text-[10px]">' +
                                ['pending', 'submitted', 'verified', 'rejected', 'skipped'].map(function (o) {
                                    return '<option value="' + o + '"' + (cur.status === o ? ' selected' : '') + '>' + o + '</option>';
                                }).join('') +
                            '</select>' +
                            '<label class="inline-flex items-center gap-1 text-[10px] text-muted"><input type="checkbox" data-emp-id="' + escapeHtml(e.empId) + '" data-lk-key="' + sd.key + '" class="eadm-stage-lock"' + (cur.locked ? ' checked' : '') + ' />Lock</label>' +
                        '</div>' +
                    '</div>';
                }).join('');

                return '<div class="e-card p-5 space-y-4">' +
                    '<div class="flex flex-wrap items-center justify-between gap-2">' +
                        '<div><h3 class="text-sm font-bold text-ink">' + escapeHtml(e.fullName) + ' (' + escapeHtml(e.empId) + ')</h3><p class="text-xs text-muted">' + escapeHtml(e.role) + ' &middot; Stages: ' + doneCount + '/12 &middot; KYC Submitted: ' + (e.kycSubmitted ? 'Yes' : 'No') + (e.kycRefNote ? ' (' + escapeHtml(e.kycRefNote) + ')' : '') + '</p></div>' +
                        '<div class="flex items-center gap-2">' +
                            '<button type="button" data-preview-emp="' + escapeHtml(e.empId) + '" class="eadm-preview-btn px-2.5 py-1 rounded-lg bg-canvas border border-line text-xs font-medium text-ink cursor-pointer">Preview /emp</button>' +
                            '<button type="button" data-del-emp="' + escapeHtml(e.empId) + '" class="eadm-del-btn px-2.5 py-1 rounded-lg border border-red-500/30 bg-red-500/10 text-red-600 text-xs font-medium cursor-pointer">Delete</button>' +
                        '</div>' +
                    '</div>' +

                    '<div class="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2 p-3 rounded-xl bg-canvas border border-line">' +
                        '<div><label class="block text-[10px] text-muted mb-1">EMP ID</label><input id="eId-' + escapeHtml(e.empId) + '" type="text" value="' + escapeHtml(e.empId) + '" class="w-full bg-surface border border-line rounded px-2 py-1 text-xs font-mono" /></div>' +
                        '<div><label class="block text-[10px] text-muted mb-1">Password</label><input id="ePass-' + escapeHtml(e.empId) + '" type="text" value="' + escapeHtml(e.password || '') + '" class="w-full bg-surface border border-line rounded px-2 py-1 text-xs font-mono" /></div>' +
                        '<div><label class="block text-[10px] text-muted mb-1">Full Name</label><input id="eName-' + escapeHtml(e.empId) + '" type="text" value="' + escapeHtml(e.fullName) + '" class="w-full bg-surface border border-line rounded px-2 py-1 text-xs" /></div>' +
                        '<div><label class="block text-[10px] text-muted mb-1">Role</label><input id="eRole-' + escapeHtml(e.empId) + '" type="text" value="' + escapeHtml(e.role) + '" class="w-full bg-surface border border-line rounded px-2 py-1 text-xs" /></div>' +
                        '<div><label class="block text-[10px] text-muted mb-1">Manager</label><input id="eMgr-' + escapeHtml(e.empId) + '" type="text" value="' + escapeHtml(e.reportingManager || '') + '" class="w-full bg-surface border border-line rounded px-2 py-1 text-xs" /></div>' +
                        '<div><label class="block text-[10px] text-muted mb-1">Joining Date</label><input id="eJoin-' + escapeHtml(e.empId) + '" type="date" value="' + escapeHtml(e.joiningDate || '') + '" class="w-full bg-surface border border-line rounded px-2 py-1 text-xs" /></div>' +
                        '<div class="col-span-2 sm:col-span-2"><label class="block text-[10px] text-muted mb-1">External KYC Link</label><input id="eKycLink-' + escapeHtml(e.empId) + '" type="url" value="' + escapeHtml(e.kycLink || '') + '" placeholder="https://..." class="w-full bg-surface border border-line rounded px-2 py-1 text-xs" /></div>' +
                        '<div><label class="block text-[10px] text-muted mb-1">Ext. KYC Status</label><select id="eExtKycSt-' + escapeHtml(e.empId) + '" class="w-full bg-surface border border-line rounded px-2 py-1 text-xs">' +
                            ['pending', 'submitted', 'verified', 'rejected'].map(function (o) { return '<option value="' + o + '"' + (((e.kycData || {}).externalKycStatus || (e.kycSubmitted ? 'submitted' : 'pending')) === o ? ' selected' : '') + '>' + o + '</option>'; }).join('') +
                        '</select></div>' +
                        '<div><label class="block text-[10px] text-muted mb-1">Manual KYC Status</label><select id="eManKycSt-' + escapeHtml(e.empId) + '" class="w-full bg-surface border border-line rounded px-2 py-1 text-xs">' +
                            ['pending', 'submitted', 'verified', 'rejected'].map(function (o) { return '<option value="' + o + '"' + (((e.kycData || {}).manualKycStatus || 'pending') === o ? ' selected' : '') + '>' + o + '</option>'; }).join('') +
                        '</select></div>' +
                        '<div><label class="block text-[10px] text-muted mb-1">Compensation / Stipend</label><input id="eComp-' + escapeHtml(e.empId) + '" type="text" value="' + escapeHtml(e.compensation || '') + '" class="w-full bg-surface border border-line rounded px-2 py-1 text-xs" /></div>' +
                        '<div class="flex items-end pb-1"><label class="inline-flex items-center gap-1.5 text-[11px] text-ink cursor-pointer"><input id="eSeq-' + escapeHtml(e.empId) + '" type="checkbox"' + (e.sequentialLock ? ' checked' : '') + ' /><span>Sequential Lock</span></label></div>' +
                    '</div>' +

                    '<details class="rounded-xl bg-canvas border border-line p-3">' +
                        '<summary class="text-xs font-semibold text-ink cursor-pointer">Inspect &amp; Edit Submitted KYC, BGV, Payroll, Exam Dates &amp; Docs</summary>' +
                        '<div class="space-y-3 mt-3 pt-3 border-t border-line text-xs">' +
                            '<div class="grid grid-cols-1 sm:grid-cols-3 gap-2">' +
                                '<div><label class="block text-[10px] text-muted mb-1">PAN Number</label><input id="eInspPan-' + escapeHtml(e.empId) + '" type="text" value="' + escapeHtml((e.kycData || {}).pan || '') + '" class="w-full bg-surface border border-line rounded px-2 py-1 text-xs" /></div>' +
                                '<div><label class="block text-[10px] text-muted mb-1">Emergency Contact</label><input id="eInspEmg-' + escapeHtml(e.empId) + '" type="text" value="' + escapeHtml((e.kycData || {}).emergency1 || '') + '" class="w-full bg-surface border border-line rounded px-2 py-1 text-xs" /></div>' +
                                '<div><label class="block text-[10px] text-muted mb-1">Pincode / City</label><input id="eInspCity-' + escapeHtml(e.empId) + '" type="text" value="' + escapeHtml((e.kycData || {}).pincode || e.city || '') + '" class="w-full bg-surface border border-line rounded px-2 py-1 text-xs" /></div>' +
                                '<div class="sm:col-span-3"><label class="block text-[10px] text-muted mb-1">Current Address</label><input id="eInspAddr-' + escapeHtml(e.empId) + '" type="text" value="' + escapeHtml((e.kycData || {}).currentAddress || '') + '" class="w-full bg-surface border border-line rounded px-2 py-1 text-xs" /></div>' +
                                '<div class="sm:col-span-3"><label class="block text-[10px] text-muted mb-1">College NOC Note (Pre-Sem)</label><input id="eInspNoc-' + escapeHtml(e.empId) + '" type="text" value="' + escapeHtml((e.bgvData || {}).collegeNocNote || '') + '" class="w-full bg-surface border border-line rounded px-2 py-1 text-xs" /></div>' +
                                '<div><label class="block text-[10px] text-muted mb-1">Bank Account No.</label><input id="eInspAcc-' + escapeHtml(e.empId) + '" type="text" value="' + escapeHtml((e.payrollData || {}).accountNumber || '') + '" class="w-full bg-surface border border-line rounded px-2 py-1 text-xs" /></div>' +
                                '<div><label class="block text-[10px] text-muted mb-1">IFSC Code</label><input id="eInspIfsc-' + escapeHtml(e.empId) + '" type="text" value="' + escapeHtml((e.payrollData || {}).ifsc || '') + '" class="w-full bg-surface border border-line rounded px-2 py-1 text-xs" /></div>' +
                                '<div><label class="block text-[10px] text-muted mb-1">UPI ID</label><input id="eInspUpi-' + escapeHtml(e.empId) + '" type="text" value="' + escapeHtml((e.payrollData || {}).upiId || '') + '" class="w-full bg-surface border border-line rounded px-2 py-1 text-xs" /></div>' +
                            '</div>' +
                            '<div class="flex flex-wrap gap-1.5">' +
                                [
                                    { label: 'Aadhaar', url: (e.kycData || {}).aadhaarUrl },
                                    { label: 'Selfie', url: (e.kycData || {}).photoUrl },
                                    { label: 'Addr Proof', url: (e.kycData || {}).addressProofUrl },
                                    { label: '10th', url: (e.bgvData || {}).tenthUrl },
                                    { label: '12th', url: (e.bgvData || {}).twelfthUrl },
                                    { label: 'Grad', url: (e.bgvData || {}).gradUrl },
                                    { label: 'Resume', url: (e.bgvData || {}).resumeUrl },
                                    { label: 'Cheque', url: (e.payrollData || {}).chequeUrl },
                                    { label: 'Speedtest', url: (e.itAuditData || {}).speedtestUrl },
                                    { label: 'Desk', url: (e.itAuditData || {}).deskPhotoUrl }
                                ].map(function (doc) {
                                    return doc.url ? '<a href="' + escapeHtml(doc.url) + '" target="_blank" rel="noopener" class="px-2.5 py-1 rounded bg-surface border border-line text-[11px] font-medium text-ink hover:underline">View ' + doc.label + '</a>' : '<span class="px-2 py-1 rounded bg-surface/50 border border-line text-[10px] text-muted">' + doc.label + ': —</span>';
                                }).join('') +
                            '</div>' +
                            (Array.isArray((e.bgvData || {}).examDates) && e.bgvData.examDates.length
                                ? '<div class="p-2.5 rounded bg-surface border border-line text-[11px]"><strong>University Exam Dates:</strong> ' + e.bgvData.examDates.map(function (ex) { return escapeHtml(ex.date + ' (' + ex.subject + ' - ' + ex.mode + ')'); }).join(', ') + '</div>'
                                : '<div class="text-[11px] text-muted">University Exam Dates: None declared</div>') +
                        '</div>' +
                    '</details>' +

                    '<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">' + stagesHtml + '</div>' +

                    '<details class="rounded-xl bg-canvas border border-line p-3">' +
                        '<summary class="text-xs font-semibold text-ink cursor-pointer">IT Provisioning, Tasks, Orientation, Deferral &amp; Final Offer</summary>' +
                        '<div class="space-y-3 mt-3 pt-3 border-t border-line">' +
                            '<div class="grid grid-cols-2 sm:grid-cols-5 gap-2">' +
                                ['officialEmail', 'githubOrg', 'projectRepo', 'erpTool', 'digitalId'].map(function (pk) {
                                    return '<div><label class="block text-[10px] text-muted mb-1">' + pk + '</label><select id="eProv-' + pk + '-' + escapeHtml(e.empId) + '" class="w-full bg-surface border border-line rounded px-2 py-1 text-[11px]"><option value="pending"' + (prov[pk] !== 'provisioned' ? ' selected' : '') + '>pending</option><option value="provisioned"' + (prov[pk] === 'provisioned' ? ' selected' : '') + '>provisioned</option></select></div>';
                                }).join('') +
                            '</div>' +
                            '<div class="space-y-2">' +
                                '<div class="text-[11px] font-semibold text-ink">Pre-Joining Tasks Review</div>' +
                                tasks.map(function (tk, ti) {
                                    return '<div class="flex flex-wrap items-center justify-between gap-2 p-2 rounded bg-surface border border-line text-xs">' +
                                        '<div class="min-w-0 flex-1"><div class="font-medium truncate">' + escapeHtml(tk.title) + '</div><div class="text-[10px] text-muted truncate">' + escapeHtml(tk.proofUrl || 'No URL') + ' · ' + escapeHtml(tk.note || '') + '</div></div>' +
                                        '<select data-emp-id="' + escapeHtml(e.empId) + '" data-tk-idx="' + ti + '" class="eadm-tk-sel bg-canvas border border-line rounded px-2 py-1 text-[11px]">' +
                                            ['pending', 'submitted', 'approved', 'revision_needed'].map(function (o) { return '<option value="' + o + '"' + (tk.status === o ? ' selected' : '') + '>' + o + '</option>'; }).join('') +
                                        '</select>' +
                                    '</div>';
                                }).join('') +
                            '</div>' +
                            '<div class="grid grid-cols-1 sm:grid-cols-3 gap-2 p-2.5 rounded bg-surface border border-line">' +
                                '<div><label class="block text-[10px] text-muted mb-1">Orientation Status (' + escapeHtml(orient.scheduledDate || 'none') + ' ' + escapeHtml(orient.scheduledTime || '') + ')</label><select id="eOrientSt-' + escapeHtml(e.empId) + '" class="w-full bg-canvas border border-line rounded px-2 py-1 text-xs">' +
                                    ['none', 'under_review', 'confirmed', 'reschedule_requested', 'cancelled'].map(function (o) { return '<option value="' + o + '"' + (orient.status === o ? ' selected' : '') + '>' + o + '</option>'; }).join('') +
                                '</select></div>' +
                                '<div class="sm:col-span-2"><label class="block text-[10px] text-muted mb-1">Orientation Google Meet Link</label><input id="eOrientMeet-' + escapeHtml(e.empId) + '" type="url" value="' + escapeHtml(orient.meetingLink || '') + '" placeholder="https://meet.google.com/..." class="w-full bg-canvas border border-line rounded px-2 py-1 text-xs" /></div>' +
                            '</div>' +
                            (def.status && def.status !== 'none'
                                ? '<div class="p-2.5 rounded bg-amber-500/10 border border-amber-500/30 flex flex-wrap items-center justify-between gap-2 text-xs">' +
                                      '<div><strong>Joining Date Request:</strong> ' + escapeHtml(def.requestedDate) + ' — ' + escapeHtml(def.reason) + '</div>' +
                                      '<select id="eDefSt-' + escapeHtml(e.empId) + '" class="bg-surface border border-line rounded px-2 py-1 text-xs"><option value="pending"' + (def.status === 'pending' ? ' selected' : '') + '>pending</option><option value="approved"' + (def.status === 'approved' ? ' selected' : '') + '>approved</option><option value="rejected"' + (def.status === 'rejected' ? ' selected' : '') + '>rejected</option></select>' +
                                  '</div>'
                                : '') +
                            '<div class="grid grid-cols-1 sm:grid-cols-12 gap-2 p-2.5 rounded bg-surface border border-line">' +
                                '<label class="sm:col-span-3 inline-flex items-center gap-2 text-xs font-semibold text-ink cursor-pointer"><input id="eOffIss-' + escapeHtml(e.empId) + '" type="checkbox"' + (off.issued ? ' checked' : '') + ' /><span>Issue Final Offer</span></label>' +
                                '<input id="eOffUrl-' + escapeHtml(e.empId) + '" type="url" value="' + escapeHtml(off.offerLetterUrl || '') + '" placeholder="Offer Letter PDF/Doc URL..." class="sm:col-span-9 bg-canvas border border-line rounded px-2.5 py-1 text-xs" />' +
                            '</div>' +
                        '</div>' +
                    '</details>' +

                    '<details class="rounded-lg bg-canvas border border-line p-3">' +
                        '<summary class="text-xs font-semibold text-ink cursor-pointer flex items-center justify-between gap-2"><span>MNC Workspace &amp; ERP Master Control (Project, Squad, KPIs, Shift, Leaves &amp; Logs)</span></summary>' +
                        '<div class="pt-3 space-y-3 text-xs">' +
                            '<div class="p-2.5 rounded bg-surface border border-line space-y-2">' +
                                '<div class="text-[10px] font-bold uppercase tracking-wider text-muted">Assigned Project &amp; Sprint Execution</div>' +
                                '<div class="grid grid-cols-1 sm:grid-cols-4 gap-2">' +
                                    '<input id="ePrjName-' + escapeHtml(e.empId) + '" type="text" value="' + escapeHtml(erpProj.name || '') + '" placeholder="Project Name" class="bg-canvas border border-line rounded px-2 py-1 text-xs" />' +
                                    '<select id="ePrjStatus-' + escapeHtml(e.empId) + '" class="bg-canvas border border-line rounded px-2 py-1 text-xs">' + ['', 'Active', 'UAT', 'Production', 'On Hold'].map(function (st) { return '<option value="' + st + '"' + ((erpProj.status || '') === st ? ' selected' : '') + '>' + (st || 'Status (None)') + '</option>'; }).join('') + '</select>' +
                                    '<input id="ePrjSprint-' + escapeHtml(e.empId) + '" type="text" value="' + escapeHtml(erpProj.sprint || '') + '" placeholder="Sprint / Milestone" class="bg-canvas border border-line rounded px-2 py-1 text-xs" />' +
                                    '<input id="ePrjDead-' + escapeHtml(e.empId) + '" type="text" value="' + escapeHtml(erpProj.deadline || '') + '" placeholder="Deadline (e.g. 2027-01-15)" class="bg-canvas border border-line rounded px-2 py-1 text-xs" />' +
                                '</div>' +
                                '<div class="grid grid-cols-1 sm:grid-cols-3 gap-2">' +
                                    '<input id="ePrjLead-' + escapeHtml(e.empId) + '" type="text" value="' + escapeHtml(erpProj.lead || '') + '" placeholder="Project Lead" class="bg-canvas border border-line rounded px-2 py-1 text-xs" />' +
                                    '<input id="ePrjRepo-' + escapeHtml(e.empId) + '" type="url" value="' + escapeHtml(erpProj.repoUrl || '') + '" placeholder="Project Repo URL" class="bg-canvas border border-line rounded px-2 py-1 text-xs" />' +
                                    '<input id="ePrjDocs-' + escapeHtml(e.empId) + '" type="url" value="' + escapeHtml(erpProj.docsUrl || '') + '" placeholder="Architecture / Docs URL" class="bg-canvas border border-line rounded px-2 py-1 text-xs" />' +
                                '</div>' +
                                '<input id="ePrjBrief-' + escapeHtml(e.empId) + '" type="text" value="' + escapeHtml(erpProj.brief || '') + '" placeholder="Project Brief / Scope..." class="w-full bg-canvas border border-line rounded px-2 py-1 text-xs" />' +
                            '</div>' +

                            '<div class="grid grid-cols-1 sm:grid-cols-4 gap-2 p-2.5 rounded bg-surface border border-line">' +
                                '<div><label class="block text-[10px] text-muted mb-1">Shift Timing</label><input id="eErpShift-' + escapeHtml(e.empId) + '" type="text" value="' + escapeHtml(erp.shiftTiming || '') + '" placeholder="e.g. 10:00 AM - 7:00 PM IST" class="w-full bg-canvas border border-line rounded px-2 py-1 text-xs" /></div>' +
                                '<div><label class="block text-[10px] text-muted mb-1">Casual Leave Bal</label><input id="eErpCl-' + escapeHtml(e.empId) + '" type="number" value="' + escapeHtml(erpLeaveBal.casual != null ? erpLeaveBal.casual : '') + '" placeholder="e.g. 6" class="w-full bg-canvas border border-line rounded px-2 py-1 text-xs" /></div>' +
                                '<div><label class="block text-[10px] text-muted mb-1">Sick Leave Bal</label><input id="eErpSl-' + escapeHtml(e.empId) + '" type="number" value="' + escapeHtml(erpLeaveBal.sick != null ? erpLeaveBal.sick : '') + '" placeholder="e.g. 6" class="w-full bg-canvas border border-line rounded px-2 py-1 text-xs" /></div>' +
                                '<div><label class="block text-[10px] text-muted mb-1">Earned Leave Bal</label><input id="eErpEl-' + escapeHtml(e.empId) + '" type="number" value="' + escapeHtml(erpLeaveBal.earned != null ? erpLeaveBal.earned : '') + '" placeholder="e.g. 12" class="w-full bg-canvas border border-line rounded px-2 py-1 text-xs" /></div>' +
                            '</div>' +

                            '<div class="grid grid-cols-1 lg:grid-cols-3 gap-2">' +
                                '<div class="p-2.5 rounded bg-surface border border-line space-y-1"><label class="block text-[10px] font-bold uppercase text-muted">Cross-Team Squad (1/line: Name | Role | Dept | Contact)</label><textarea id="eErpCross-' + escapeHtml(e.empId) + '" rows="3" placeholder="Rohan | Backend Lead | API | @rohan" class="w-full bg-canvas border border-line rounded p-1.5 text-[11px] font-mono">' + escapeHtml(erpCross.map(function (m) { return [m.name || '', m.role || '', m.department || '', m.contact || ''].join(' | '); }).join('\n')) + '</textarea></div>' +
                                '<div class="p-2.5 rounded bg-surface border border-line space-y-1"><label class="block text-[10px] font-bold uppercase text-muted">KPIs / OKRs (1/line: Metric | Target | Status)</label><textarea id="eErpKpis-' + escapeHtml(e.empId) + '" rows="3" placeholder="PR Turnaround | < 24h | On Track" class="w-full bg-canvas border border-line rounded p-1.5 text-[11px] font-mono">' + escapeHtml(erpKpis.map(function (k) { return [k.metric || '', k.target || '', k.status || 'Active'].join(' | '); }).join('\n')) + '</textarea></div>' +
                                '<div class="p-2.5 rounded bg-surface border border-line space-y-1"><label class="block text-[10px] font-bold uppercase text-muted">IT Assets (1/line: Asset Name | Tag/Serial)</label><textarea id="eErpAssets-' + escapeHtml(e.empId) + '" rows="3" placeholder="MacBook Pro M3 | VF-AST-014" class="w-full bg-canvas border border-line rounded p-1.5 text-[11px] font-mono">' + escapeHtml(erpAssets.map(function (a) { return [a.name || '', a.tag || ''].join(' | '); }).join('\n')) + '</textarea></div>' +
                            '</div>' +

                            '<div class="grid grid-cols-1 lg:grid-cols-3 gap-3">' +
                                '<div class="p-2.5 rounded bg-surface border border-line space-y-1.5">' +
                                    '<div class="text-[10px] font-bold uppercase tracking-wider text-muted">Attendance Punches (' + erpAtt.length + ')</div>' +
                                    (erpAtt.length ? erpAtt.slice(0, 6).map(function (a) {
                                        return '<div class="flex items-center justify-between text-[11px] border-b border-line/60 pb-1 last:border-0"><span class="font-mono text-ink">' + escapeHtml(a.date) + '</span><span class="text-muted">' + escapeHtml(a.clockIn || '--') + ' &rarr; ' + escapeHtml(a.clockOut || 'Active') + '</span></div>';
                                    }).join('') : '<div class="text-[11px] text-muted">No punches yet.</div>') +
                                '</div>' +
                                '<div class="p-2.5 rounded bg-surface border border-line space-y-1.5">' +
                                    '<div class="text-[10px] font-bold uppercase tracking-wider text-muted">Leave Requests (' + erpLeaves.length + ')</div>' +
                                    (erpLeaves.length ? erpLeaves.slice(0, 6).map(function (lv) {
                                        return '<div class="p-1.5 rounded bg-canvas border border-line space-y-1">' +
                                            '<div class="flex items-center justify-between gap-1"><strong class="text-[11px] text-ink">' + escapeHtml(lv.type) + '</strong><span class="text-[10px] px-1.5 py-0.5 rounded border border-line text-muted">' + escapeHtml(lv.status || 'pending') + '</span></div>' +
                                            '<div class="text-[10px] text-muted">' + escapeHtml(lv.fromDate) + ' to ' + escapeHtml(lv.toDate) + ' — ' + escapeHtml(lv.reason) + '</div>' +
                                            '<div class="flex gap-1.5 pt-0.5">' +
                                                '<button type="button" data-emp-id="' + escapeHtml(e.empId) + '" data-leave-id="' + escapeHtml(lv.id) + '" data-leave-st="approved" class="eadm-leave-act px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-semibold text-emerald-500 cursor-pointer">Approve</button>' +
                                                '<button type="button" data-emp-id="' + escapeHtml(e.empId) + '" data-leave-id="' + escapeHtml(lv.id) + '" data-leave-st="rejected" class="eadm-leave-act px-2 py-0.5 rounded bg-red-500/15 border border-red-500/30 text-[10px] font-semibold text-red-500 cursor-pointer">Reject</button>' +
                                            '</div>' +
                                        '</div>';
                                    }).join('') : '<div class="text-[11px] text-muted">No leave requests.</div>') +
                                '</div>' +
                                '<div class="p-2.5 rounded bg-surface border border-line space-y-1.5">' +
                                    '<div class="text-[10px] font-bold uppercase tracking-wider text-muted">Daily Work Logs (' + erpTs.length + ')</div>' +
                                    (erpTs.length ? erpTs.slice(0, 6).map(function (ts) {
                                        return '<div class="text-[11px] border-b border-line/60 pb-1 last:border-0"><span class="font-mono text-muted">' + escapeHtml(ts.date) + ' (' + escapeHtml(ts.hours) + 'h):</span> <span class="text-ink">' + escapeHtml(ts.summary) + '</span></div>';
                                    }).join('') : '<div class="text-[11px] text-muted">No work logs yet.</div>') +
                                '</div>' +
                            '</div>' +
                        '</div>' +
                    '</details>' +

                    '<details class="rounded-lg bg-canvas border border-line p-3">' +
                        '<summary class="text-xs font-semibold text-ink cursor-pointer flex items-center justify-between gap-2"><span>Access, Lock &amp; Visibility Controls (7 Power Switches)</span>' + (ac.accountState && ac.accountState !== 'active' ? '<span class="px-2 py-0.5 rounded-full bg-red-500/15 text-red-500 text-[10px] font-bold">' + escapeHtml(ac.accountState) + '</span>' : (ac.readOnlyMode ? '<span class="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-500 text-[10px] font-bold">read-only</span>' : '')) + '</summary>' +
                        '<div class="pt-3 space-y-3">' +
                            '<div class="grid grid-cols-1 sm:grid-cols-12 gap-2 p-2.5 rounded bg-surface border border-line">' +
                                '<div class="sm:col-span-4"><label class="block text-[10px] text-muted mb-1">1. Pipeline / Profile Access State</label><select id="eAcState-' + escapeHtml(e.empId) + '" class="w-full bg-canvas border border-line rounded px-2 py-1 text-xs">' +
                                    [
                                        { v: 'active', l: 'Active (Normal Access)' },
                                        { v: 'pipeline_closed', l: 'Hiring Pipeline Temporarily Closed' },
                                        { v: 'profile_locked', l: 'Employee Profile Temporarily Locked' },
                                        { v: 'profile_blocked', l: 'Employee Profile Blocked' }
                                    ].map(function (o) { return '<option value="' + o.v + '"' + ((ac.accountState || 'active') === o.v ? ' selected' : '') + '>' + o.l + '</option>'; }).join('') +
                                '</select></div>' +
                                '<div class="sm:col-span-8"><label class="block text-[10px] text-muted mb-1">Custom Lock / Closed Message (Shown on /emp)</label><input id="eAcReason-' + escapeHtml(e.empId) + '" type="text" value="' + escapeHtml(ac.lockReason || '') + '" placeholder="e.g. Hiring pipeline paused until Monday or contact HR..." class="w-full bg-canvas border border-line rounded px-2.5 py-1 text-xs" /></div>' +
                            '</div>' +
                            '<div class="grid grid-cols-1 sm:grid-cols-3 gap-2 p-2.5 rounded bg-surface border border-line text-xs">' +
                                '<label class="inline-flex items-center gap-2 font-medium text-ink cursor-pointer"><input id="eAcReadOnly-' + escapeHtml(e.empId) + '" type="checkbox"' + (ac.readOnlyMode ? ' checked' : '') + ' /><span>2. Freeze Edits (Read-Only Mode)</span></label>' +
                                '<label class="inline-flex items-center gap-2 font-medium text-ink cursor-pointer"><input id="eAcBypass-' + escapeHtml(e.empId) + '" type="checkbox"' + (ac.bypassStageGates ? ' checked' : '') + ' /><span>3. Bypass Sequential Stage Gates</span></label>' +
                                '<div class="flex items-center gap-2"><input id="eAcExpires-' + escapeHtml(e.empId) + '" type="datetime-local" title="4. Portal Access Expiry" value="' + escapeHtml(ac.accessExpiresAt || '') + '" class="flex-1 bg-canvas border border-line rounded px-2 py-1 text-[11px]" /><button type="button" data-emp-id="' + escapeHtml(e.empId) + '" class="eadm-force-logout-btn px-2.5 py-1 rounded bg-red-500/10 border border-red-500/30 text-[10px] font-semibold text-red-500 cursor-pointer shrink-0">Force Logout</button></div>' +
                            '</div>' +
                            '<div class="grid grid-cols-1 sm:grid-cols-12 gap-2 p-2.5 rounded bg-surface border border-line">' +
                                '<div class="sm:col-span-3"><label class="block text-[10px] text-muted mb-1">5. Priority Hold Banner Level</label><select id="eAcBannerLevel-' + escapeHtml(e.empId) + '" class="w-full bg-canvas border border-line rounded px-2 py-1 text-xs">' +
                                    ['info', 'warning', 'critical'].map(function (lv) { return '<option value="' + lv + '"' + ((acBanner.level || 'info') === lv ? ' selected' : '') + '>' + lv + '</option>'; }).join('') +
                                '</select></div>' +
                                '<div class="sm:col-span-9"><label class="block text-[10px] text-muted mb-1">Hold / Maintenance Banner Text (Leave blank to hide)</label><input id="eAcBannerText-' + escapeHtml(e.empId) + '" type="text" value="' + escapeHtml(acBanner.text || '') + '" placeholder="e.g. Joining On Hold — Document Audit in Progress..." class="w-full bg-canvas border border-line rounded px-2.5 py-1 text-xs" /></div>' +
                            '</div>' +
                            '<div class="p-2.5 rounded bg-surface border border-line space-y-1.5">' +
                                '<div class="text-[10px] font-semibold text-muted uppercase tracking-wider">6. Hide Specific Tabs from Employee</div>' +
                                '<div class="flex flex-wrap gap-3 text-xs">' +
                                    ['profile', 'kyc', 'bgv', 'payroll', 'compliance', 'it', 'tasks', 'orientation', 'offer', 'support'].map(function (tk) {
                                        return '<label class="inline-flex items-center gap-1.5 cursor-pointer text-ink"><input type="checkbox" data-emp-id="' + escapeHtml(e.empId) + '" value="' + tk + '" class="eadm-hide-tab"' + (acHidden.indexOf(tk) !== -1 ? ' checked' : '') + ' /><span>' + tk + '</span></label>';
                                    }).join('') +
                                '</div>' +
                            '</div>' +
                            '<div class="p-2.5 rounded bg-surface border border-line space-y-1.5">' +
                                '<label class="block text-[10px] font-semibold text-muted uppercase tracking-wider">7. Employee Portal Mode (Post-Onboarding Workspace)</label>' +
                                '<select id="eAcEmpMode-' + escapeHtml(e.empId) + '" class="w-full bg-canvas border border-line rounded px-2 py-1.5 text-xs">' +
                                    [
                                        { v: 'auto', l: 'Auto (Open after all 12 pre-joining stages + Offer Acceptance)' },
                                        { v: 'force_open', l: 'Force Open Employee Portal (Admin Override)' },
                                        { v: 'force_lock', l: 'Keep Locked in Pre-Joining Mode (Admin Hold)' }
                                    ].map(function (o) { return '<option value="' + o.v + '"' + ((ac.employeePortalMode || 'auto') === o.v ? ' selected' : '') + '>' + o.l + '</option>'; }).join('') +
                                '</select>' +
                            '</div>' +
                        '</div>' +
                    '</details>' +

                    '<div class="grid grid-cols-1 sm:grid-cols-12 gap-2">' +
                        '<input id="eRem-' + escapeHtml(e.empId) + '" type="text" value="' + escapeHtml(e.adminRemarks || '') + '" placeholder="HR / Manager Remarks..." class="sm:col-span-9 bg-canvas border border-line rounded-lg px-3 py-1.5 text-xs outline-none" />' +
                        '<button type="button" data-save-emp="' + escapeHtml(e.empId) + '" class="eadm-save-btn sm:col-span-3 py-1.5 px-4 rounded-lg brand-grad text-xs font-semibold cursor-pointer">Save Employee</button>' +
                    '</div>' +
                '</div>';
            }).join('');

            body = addHtml + empCards;
        } else if (empAdminSub === 'alerts') {
            body =
                '<div class="grid grid-cols-1 lg:grid-cols-12 gap-5">' +
                    '<div class="lg:col-span-5 e-card p-4 space-y-3 h-fit">' +
                        '<div class="text-sm font-semibold text-ink">Send Forced Manager / HR Alert</div>' +
                        '<select id="eaTarget" class="w-full bg-canvas border border-line rounded-lg px-2.5 py-1.5 text-xs"><option value="">All Employees</option>' + emps.map(function (e) { return '<option value="' + escapeHtml(e.empId) + '">' + escapeHtml(e.fullName) + ' (' + escapeHtml(e.empId) + ')</option>'; }).join('') + '</select>' +
                        '<input id="eaSender" type="text" value="Reporting Manager" placeholder="Sender Name" class="w-full bg-canvas border border-line rounded-lg px-2.5 py-1.5 text-xs" />' +
                        '<input id="eaTitle" type="text" placeholder="Alert Title" class="w-full bg-canvas border border-line rounded-lg px-2.5 py-1.5 text-xs" />' +
                        '<textarea id="eaMsg" rows="3" placeholder="Mandatory message..." class="w-full bg-canvas border border-line rounded-lg p-2.5 text-xs"></textarea>' +
                        '<button type="button" id="eaSendBtn" class="w-full py-2 rounded-lg brand-grad text-xs font-semibold cursor-pointer">Send Forced Alert</button>' +
                    '</div>' +
                    '<div class="lg:col-span-7 space-y-3">' +
                        (alerts.length ? alerts.map(function (a) {
                            return '<div class="e-card p-4 space-y-2"><div class="flex justify-between items-center"><span class="text-xs font-semibold text-ink">' + escapeHtml(a.title) + ' (' + escapeHtml(a.targetEmpId || 'All') + ')</span><button type="button" data-del-ea="' + a.id + '" class="eadm-del-alert text-xs text-red-600 cursor-pointer">Delete</button></div><p class="text-xs text-muted">' + escapeHtml(a.message) + '</p>' +
                                (a.responses && a.responses.length ? a.responses.map(function (r) { return '<div class="p-2 rounded bg-canvas border border-line text-xs"><strong>' + escapeHtml(r.employeeName) + ':</strong> ' + escapeHtml(r.answer) + '</div>'; }).join('') : '<div class="text-[11px] text-amber-600">Awaiting response</div>') +
                            '</div>';
                        }).join('') : '<div class="e-card p-6 text-center text-xs text-muted">No alerts sent.</div>') +
                    '</div>' +
                '</div>';
        } else if (empAdminSub === 'tickets') {
            body =
                '<div class="space-y-3">' +
                    (tickets.length ? tickets.map(function (t) {
                        var msgs = Array.isArray(t.messages) ? t.messages : [];
                        return '<div class="e-card p-4 space-y-2.5"><div class="flex justify-between items-center"><span class="text-xs font-semibold">' + escapeHtml(t.employeeName) + ' (' + escapeHtml(t.empId) + ') &middot; ' + escapeHtml(t.subject) + '</span><select id="etAdmSt-' + t.id + '" class="bg-canvas border border-line rounded px-2 py-0.5 text-[11px]"><option value="open"' + (t.status === 'open' ? ' selected' : '') + '>open</option><option value="in_progress"' + (t.status === 'in_progress' ? ' selected' : '') + '>in_progress</option><option value="resolved"' + (t.status === 'resolved' ? ' selected' : '') + '>resolved</option></select></div><p class="text-xs text-muted">' + escapeHtml(t.message) + '</p>' +
                            msgs.map(function (m) { return '<div class="p-2 rounded bg-canvas border border-line text-xs"><strong>' + escapeHtml(m.senderName) + ':</strong> ' + escapeHtml(m.message) + '</div>'; }).join('') +
                            '<div class="flex gap-2"><input id="etAdmRep-' + t.id + '" type="text" placeholder="Reply..." class="flex-1 bg-canvas border border-line rounded-lg px-3 py-1.5 text-xs" /><button type="button" data-eadm-tid="' + t.id + '" class="eadm-rep-btn px-3.5 py-1.5 rounded-lg brand-grad text-xs font-semibold cursor-pointer">Send</button></div></div>';
                    }).join('') : '<div class="e-card p-6 text-center text-xs text-muted">No employee tickets.</div>') +
                '</div>';
        } else if (empAdminSub === 'logs') {
            body =
                '<div class="e-card divide-y divide-line overflow-hidden">' +
                    (logs.length ? logs.map(function (l) {
                        var dt = l.createdAt ? new Date(l.createdAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
                        return '<div class="p-3 flex items-center justify-between gap-3 text-xs"><div><span class="font-semibold text-ink">' + escapeHtml(l.actorName) + '</span> <span class="text-muted">(' + escapeHtml(l.empId || 'System') + ')</span> &middot; <strong>' + escapeHtml(l.action) + '</strong>' + (l.detail ? ' — <span class="text-muted">' + escapeHtml(l.detail) + '</span>' : '') + '</div><span class="text-[10px] text-muted shrink-0 tabular-nums">' + escapeHtml(dt) + '</span></div>';
                    }).join('') : '<div class="p-6 text-center text-xs text-muted">No activity logs yet.</div>') +
                '</div>';
        } else {
            body =
                '<div class="e-card p-5 space-y-4 max-w-3xl">' +
                    '<div class="text-sm font-bold text-ink">/emp Portal Branding &amp; Legal Clauses CMS</div>' +
                    '<div class="grid grid-cols-1 sm:grid-cols-2 gap-3">' +
                        '<div><label class="block text-[11px] text-muted mb-1">Brand Name</label><input id="ecmsBrand" type="text" value="' + escapeHtml(cfg.brandName || '') + '" class="w-full bg-canvas border border-line rounded-lg px-3 py-1.5 text-xs" /></div>' +
                        '<div><label class="block text-[11px] text-muted mb-1">Portal Title</label><input id="ecmsTitle" type="text" value="' + escapeHtml(cfg.portalTitle || '') + '" class="w-full bg-canvas border border-line rounded-lg px-3 py-1.5 text-xs" /></div>' +
                        '<div class="sm:col-span-2"><label class="block text-[11px] text-muted mb-1">Live Announcement Banner</label><input id="ecmsBanner" type="text" value="' + escapeHtml(cfg.announcementBanner || '') + '" class="w-full bg-canvas border border-line rounded-lg px-3 py-1.5 text-xs" /></div>' +
                    '</div>' +
                    '<button type="button" id="ecmsSaveBtn" class="px-5 py-2 rounded-lg brand-grad text-xs font-semibold cursor-pointer">Save /emp CMS</button>' +
                '</div>';
        }

        container.innerHTML = subNav + body;

        container.querySelectorAll('.eadm-sub-btn').forEach(function (b) {
            b.addEventListener('click', function () { empAdminSub = b.getAttribute('data-eadm-sub'); window.renderEmpAdminModule(container, adminToken, apiJson, showToast, escapeHtml, playSound); });
        });

        var createBtn = document.getElementById('eadmCreateBtn');
        if (createBtn) {
            createBtn.addEventListener('click', async function () {
                var payload = {
                    empId: document.getElementById('newEmpId').value.trim(),
                    password: document.getElementById('newEmpPass').value.trim(),
                    fullName: document.getElementById('newEmpName').value.trim(),
                    sourceCid: document.getElementById('newEmpSrcCid').value.trim(),
                    role: document.getElementById('newEmpRole').value.trim(),
                    reportingManager: document.getElementById('newEmpMgr').value.trim(),
                    joiningDate: document.getElementById('newEmpJoin').value
                };
                if (!payload.empId || !payload.password || !payload.fullName) return showToast('Fill EMP ID, Password, and Name.');
                await apiJson('/api/admin/emp/employees', { method: 'POST', headers: { 'x-admin-token': adminToken }, body: JSON.stringify(payload) });
                if (playSound) playSound('save');
                showToast('Employee created.');
                window.renderEmpAdminModule(container, adminToken, apiJson, showToast, escapeHtml, playSound);
            });
        }

        container.querySelectorAll('.eadm-preview-btn').forEach(function (b) {
            b.addEventListener('click', function () {
                var id = b.getAttribute('data-preview-emp');
                try { localStorage.setItem('vforever_emp_session_v1', JSON.stringify({ empId: id })); } catch (e) {}
                window.open('/emp', '_blank', 'noopener');
            });
        });

        container.querySelectorAll('.eadm-del-btn').forEach(function (b) {
            b.addEventListener('click', async function () {
                var id = b.getAttribute('data-del-emp');
                if (!window.confirm('Delete employee ' + id + '?')) return;
                await apiJson('/api/admin/emp/employees/' + encodeURIComponent(id), { method: 'DELETE', headers: { 'x-admin-token': adminToken } });
                showToast('Deleted.');
                window.renderEmpAdminModule(container, adminToken, apiJson, showToast, escapeHtml, playSound);
            });
        });

        container.querySelectorAll('.eadm-nudge-btn').forEach(function (b) {
            b.addEventListener('click', async function () {
                var id = b.getAttribute('data-nudge-emp');
                var sk = b.getAttribute('data-nudge-stage');
                var title = b.getAttribute('data-nudge-title');
                await apiJson('/api/admin/emp/nudge', {
                    method: 'POST',
                    headers: { 'x-admin-token': adminToken },
                    body: JSON.stringify({ targetEmpId: id, senderName: 'People Operations', title: title, message: 'Please complete this pending pre-joining stage immediately and submit for verification.', stageKey: sk })
                });
                if (playSound) playSound('send');
                showToast('Nudge sent to ' + id);
            });
        });

        container.querySelectorAll('.eadm-save-btn').forEach(function (b) {
            b.addEventListener('click', async function () {
                var id = b.getAttribute('data-save-emp');
                var empObj = emps.find(function (x) { return x.empId === id; }) || {};
                var nextStages = Object.assign({}, empObj.stageStatuses || {});
                container.querySelectorAll('.eadm-stage-sel[data-emp-id="' + id + '"]').forEach(function (sel) {
                    var k = sel.getAttribute('data-st-key');
                    nextStages[k] = Object.assign({}, nextStages[k] || {}, { status: sel.value });
                });
                container.querySelectorAll('.eadm-stage-lock[data-emp-id="' + id + '"]').forEach(function (chk) {
                    var k = chk.getAttribute('data-lk-key');
                    nextStages[k] = Object.assign({}, nextStages[k] || {}, { locked: chk.checked });
                });

                var nextProv = {};
                ['officialEmail', 'githubOrg', 'projectRepo', 'erpTool', 'digitalId'].forEach(function (pk) {
                    var el = document.getElementById('eProv-' + pk + '-' + id);
                    if (el) nextProv[pk] = el.value;
                });

                var nextTasks = (empObj.tasksData || []).map(function (t, ti) {
                    var sel = container.querySelector('.eadm-tk-sel[data-emp-id="' + id + '"][data-tk-idx="' + ti + '"]');
                    return sel ? Object.assign({}, t, { status: sel.value }) : t;
                });

                var nextOrient = Object.assign({}, empObj.orientationData || {}, {
                    status: document.getElementById('eOrientSt-' + id).value,
                    meetingLink: document.getElementById('eOrientMeet-' + id).value.trim()
                });

                var defEl = document.getElementById('eDefSt-' + id);
                var nextDef = empObj.deferralRequest || {};
                var joinDateVal = document.getElementById('eJoin-' + id).value;
                if (defEl) {
                    nextDef = Object.assign({}, nextDef, { status: defEl.value });
                    if (defEl.value === 'approved' && nextDef.requestedDate) joinDateVal = nextDef.requestedDate;
                }

                var nextOffer = Object.assign({}, empObj.offerData || {}, {
                    issued: document.getElementById('eOffIss-' + id).checked,
                    offerLetterUrl: document.getElementById('eOffUrl-' + id).value.trim()
                });

                var nextKyc = Object.assign({}, empObj.kycData || {}, {
                    externalKycStatus: document.getElementById('eExtKycSt-' + id).value,
                    manualKycStatus: document.getElementById('eManKycSt-' + id).value,
                    pan: document.getElementById('eInspPan-' + id).value.trim().toUpperCase(),
                    emergency1: document.getElementById('eInspEmg-' + id).value.trim(),
                    pincode: document.getElementById('eInspCity-' + id).value.trim(),
                    currentAddress: document.getElementById('eInspAddr-' + id).value.trim()
                });
                var nextBgv = Object.assign({}, empObj.bgvData || {}, {
                    collegeNocNote: document.getElementById('eInspNoc-' + id).value.trim()
                });
                var nextPay = Object.assign({}, empObj.payrollData || {}, {
                    accountNumber: document.getElementById('eInspAcc-' + id).value.trim(),
                    ifsc: document.getElementById('eInspIfsc-' + id).value.trim().toUpperCase(),
                    upiId: document.getElementById('eInspUpi-' + id).value.trim()
                });
                var hiddenTabs = [];
                container.querySelectorAll('.eadm-hide-tab[data-emp-id="' + id + '"]:checked').forEach(function (chk) {
                    hiddenTabs.push(chk.value);
                });
                var prevAc = empObj.accessControls || {};
                var nextAccess = {
                    accountState: document.getElementById('eAcState-' + id).value,
                    lockReason: document.getElementById('eAcReason-' + id).value.trim(),
                    readOnlyMode: document.getElementById('eAcReadOnly-' + id).checked,
                    bypassStageGates: document.getElementById('eAcBypass-' + id).checked,
                    employeePortalMode: document.getElementById('eAcEmpMode-' + id).value,
                    accessExpiresAt: document.getElementById('eAcExpires-' + id).value,
                    holdBanner: {
                        level: document.getElementById('eAcBannerLevel-' + id).value,
                        text: document.getElementById('eAcBannerText-' + id).value.trim()
                    },
                    hiddenTabs: hiddenTabs,
                    forceLogoutAt: prevAc.forceLogoutAt || null
                };

                var prevErp = empObj.erpData || {};
                var parseLines = function (elId) {
                    return document.getElementById(elId).value.split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
                };
                var nextErp = Object.assign({}, prevErp, {
                    project: {
                        name: document.getElementById('ePrjName-' + id).value.trim(),
                        status: document.getElementById('ePrjStatus-' + id).value,
                        sprint: document.getElementById('ePrjSprint-' + id).value.trim(),
                        deadline: document.getElementById('ePrjDead-' + id).value.trim(),
                        lead: document.getElementById('ePrjLead-' + id).value.trim(),
                        repoUrl: document.getElementById('ePrjRepo-' + id).value.trim(),
                        docsUrl: document.getElementById('ePrjDocs-' + id).value.trim(),
                        brief: document.getElementById('ePrjBrief-' + id).value.trim()
                    },
                    shiftTiming: document.getElementById('eErpShift-' + id).value.trim(),
                    leaveBalance: {
                        casual: document.getElementById('eErpCl-' + id).value === '' ? null : Number(document.getElementById('eErpCl-' + id).value),
                        sick: document.getElementById('eErpSl-' + id).value === '' ? null : Number(document.getElementById('eErpSl-' + id).value),
                        earned: document.getElementById('eErpEl-' + id).value === '' ? null : Number(document.getElementById('eErpEl-' + id).value)
                    },
                    crossTeam: parseLines('eErpCross-' + id).map(function (line) {
                        var p = line.split('|').map(function (s) { return s.trim(); });
                        return { name: p[0] || '', role: p[1] || '', department: p[2] || '', contact: p[3] || '' };
                    }),
                    kpis: parseLines('eErpKpis-' + id).map(function (line) {
                        var p = line.split('|').map(function (s) { return s.trim(); });
                        return { metric: p[0] || '', target: p[1] || '', status: p[2] || 'Active' };
                    }),
                    assets: parseLines('eErpAssets-' + id).map(function (line) {
                        var p = line.split('|').map(function (s) { return s.trim(); });
                        return { name: p[0] || '', tag: p[1] || '' };
                    })
                });

                var payload = {
                    newEmpId: document.getElementById('eId-' + id).value.trim(),
                    password: document.getElementById('ePass-' + id).value.trim(),
                    fullName: document.getElementById('eName-' + id).value.trim(),
                    role: document.getElementById('eRole-' + id).value.trim(),
                    reportingManager: document.getElementById('eMgr-' + id).value.trim(),
                    joiningDate: joinDateVal,
                    kycLink: document.getElementById('eKycLink-' + id).value.trim(),
                    compensation: document.getElementById('eComp-' + id).value.trim(),
                    sequentialLock: document.getElementById('eSeq-' + id).checked,
                    stageStatuses: nextStages,
                    kycData: nextKyc,
                    bgvData: nextBgv,
                    payrollData: nextPay,
                    itProvisioning: nextProv,
                    tasksData: nextTasks,
                    orientationData: nextOrient,
                    deferralRequest: nextDef,
                    offerData: nextOffer,
                    accessControls: nextAccess,
                    erpData: nextErp,
                    adminRemarks: document.getElementById('eRem-' + id).value.trim(),
                    adminAction: 'Updated Employee ' + id
                };
                await apiJson('/api/admin/emp/employees/' + encodeURIComponent(id), { method: 'PUT', headers: { 'x-admin-token': adminToken }, body: JSON.stringify(payload) });
                if (playSound) playSound('save');
                showToast('Saved ' + payload.newEmpId);
                window.renderEmpAdminModule(container, adminToken, apiJson, showToast, escapeHtml, playSound);
            });
        });

        container.querySelectorAll('.eadm-leave-act').forEach(function (btn) {
            btn.addEventListener('click', async function () {
                var id = btn.getAttribute('data-emp-id');
                var lid = btn.getAttribute('data-leave-id');
                var st = btn.getAttribute('data-leave-st');
                var empObj = emps.find(function (x) { return x.empId === id; });
                if (!empObj) return;
                var curErp = empObj.erpData || {};
                var nextLeaves = (Array.isArray(curErp.leaves) ? curErp.leaves : []).map(function (lv) {
                    return String(lv.id) === String(lid) ? Object.assign({}, lv, { status: st }) : lv;
                });
                await apiJson('/api/admin/emp/employees/' + encodeURIComponent(id), {
                    method: 'PUT',
                    headers: { 'x-admin-token': adminToken },
                    body: JSON.stringify({ erpData: Object.assign({}, curErp, { leaves: nextLeaves }), adminAction: 'Leave ' + st, adminDetail: 'Leave ID ' + lid })
                });
                if (playSound) playSound('save');
                showToast('Leave marked ' + st + '.');
                window.renderEmpAdminModule(container, adminToken, apiJson, showToast, escapeHtml, playSound);
            });
        });

        container.querySelectorAll('.eadm-force-logout-btn').forEach(function (b) {
            b.addEventListener('click', async function () {
                var id = b.getAttribute('data-emp-id');
                var empObj = emps.find(function (x) { return x.empId === id; }) || {};
                var nextAc = Object.assign({}, empObj.accessControls || {}, { forceLogoutAt: new Date().toISOString() });
                await apiJson('/api/admin/emp/employees/' + encodeURIComponent(id), {
                    method: 'PUT',
                    headers: { 'x-admin-token': adminToken },
                    body: JSON.stringify({ accessControls: nextAc, adminAction: 'Forced Employee Logout', adminDetail: 'Invalidated active /emp session' })
                });
                if (playSound) playSound('save');
                showToast('Session invalidated for ' + id);
                window.renderEmpAdminModule(container, adminToken, apiJson, showToast, escapeHtml, playSound);
            });
        });

        var eaSend = document.getElementById('eaSendBtn');
        if (eaSend) {
            eaSend.addEventListener('click', async function () {
                await apiJson('/api/admin/emp/nudge', {
                    method: 'POST',
                    headers: { 'x-admin-token': adminToken },
                    body: JSON.stringify({
                        targetEmpId: document.getElementById('eaTarget').value || null,
                        senderName: document.getElementById('eaSender').value.trim(),
                        title: document.getElementById('eaTitle').value.trim(),
                        message: document.getElementById('eaMsg').value.trim()
                    })
                });
                if (playSound) playSound('send');
                showToast('Alert sent.');
                window.renderEmpAdminModule(container, adminToken, apiJson, showToast, escapeHtml, playSound);
            });
        }

        container.querySelectorAll('.eadm-del-alert').forEach(function (b) {
            b.addEventListener('click', async function () {
                await apiJson('/api/admin/emp/alerts/' + b.getAttribute('data-del-ea'), { method: 'DELETE', headers: { 'x-admin-token': adminToken } });
                window.renderEmpAdminModule(container, adminToken, apiJson, showToast, escapeHtml, playSound);
            });
        });

        container.querySelectorAll('.eadm-rep-btn').forEach(function (b) {
            b.addEventListener('click', async function () {
                var tid = b.getAttribute('data-eadm-tid');
                await apiJson('/api/admin/emp/tickets/' + tid, {
                    method: 'PUT',
                    headers: { 'x-admin-token': adminToken },
                    body: JSON.stringify({ status: document.getElementById('etAdmSt-' + tid).value, adminReply: document.getElementById('etAdmRep-' + tid).value.trim() })
                });
                if (playSound) playSound('send');
                showToast('Reply sent.');
                window.renderEmpAdminModule(container, adminToken, apiJson, showToast, escapeHtml, playSound);
            });
        });

        var ecmsSave = document.getElementById('ecmsSaveBtn');
        if (ecmsSave) {
            ecmsSave.addEventListener('click', async function () {
                await apiJson('/api/admin/emp/config', {
                    method: 'PUT',
                    headers: { 'x-admin-token': adminToken },
                    body: JSON.stringify({
                        brandName: document.getElementById('ecmsBrand').value.trim(),
                        portalTitle: document.getElementById('ecmsTitle').value.trim(),
                        announcementBanner: document.getElementById('ecmsBanner').value.trim()
                    })
                });
                if (playSound) playSound('save');
                showToast('/emp CMS updated.');
                window.renderEmpAdminModule(container, adminToken, apiJson, showToast, escapeHtml, playSound);
            });
        }
    };
})();
