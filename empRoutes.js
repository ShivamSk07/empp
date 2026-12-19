const DEFAULT_EMP_CONFIG = {
    brandName: 'Vforever',
    portalTitle: 'People & Pre-Joining',
    announcementBanner: '',
    clauses: [
        { id: 'c_nda', title: '1. Non-Disclosure Agreement (NDA)', text: 'I agree not to disclose, share, or publish any proprietary code, client data, internal architecture, credentials, or business strategies of Vforever during or after my association.' },
        { id: 'c_ip', title: '2. Intellectual Property & Code Ownership', text: 'All software, designs, documentation, and deliverables created by me during my engagement with Vforever shall remain the sole intellectual property of Vforever.' },
        { id: 'c_moonlight', title: '3. Anti-Moonlighting & Zero Dual-Employment', text: 'I confirm that I am not engaged in any concurrent full-time/part-time employment, conflicting freelance contract, or competing agency work during my term.' },
        { id: 'c_schedule', title: '4. 6-Day Work Week & 3-Week No-Holiday Policy', text: 'I acknowledge the 6-day work week schedule and the mandatory 3-week initial onboarding period without planned holidays.' },
        { id: 'c_privacy', title: '5. Data Privacy & Client Confidentiality', text: 'I will never store client credentials or production data on personal public repositories, unencrypted drives, or unauthorized cloud tools.' },
        { id: 'c_social', title: '6. Social Media & Public Disclosure Policy', text: 'I will not post internal screenshots, project names, compensation details, or confidential company updates on social media or public forums.' },
        { id: 'c_conduct', title: '7. Code of Conduct & Disciplinary Compliance', text: 'I agree to uphold professional communication, meet committed deadlines, and comply with all Vforever engineering and HR guidelines.' }
    ],
    quiz: [
        { id: 'q1', q: 'Can you push company project code to a personal public GitHub repository for portfolio showcase?', opts: ['Yes, after removing .env', 'No, all project code is strictly confidential IP', 'Only frontend components', 'Yes, with a private link'], ans: 1 },
        { id: 'q2', q: 'What is the policy regarding concurrent freelance or second jobs during your active term?', opts: ['Allowed on weekends', 'Strictly prohibited (Zero Dual-Employment)', 'Allowed if remote', 'No policy exists'], ans: 1 },
        { id: 'q3', q: 'What should you do if you accidentally commit an API key or database URL?', opts: ['Ignore it if repo is private', 'Immediately report to Reporting Manager/IT and rotate credentials', 'Delete the file in next commit only', 'Wait for weekly standup'], ans: 1 },
        { id: 'q4', q: 'Which of the following is true about the initial 3-week onboarding phase?', opts: ['Flexible 3-day week', 'Mandatory 3-week no-holiday onboarding on 6-day schedule', 'Optional attendance', 'Self-paced without check-ins'], ans: 1 },
        { id: 'q5', q: 'Are you permitted to share client names or internal dashboard screenshots on LinkedIn?', opts: ['Yes, for networking', 'No, strictly prohibited without written approval', 'Only after 1 month', 'Yes, if blurred'], ans: 1 },
        { id: 'q6', q: 'Who owns the intellectual property of code and modules built for Vforever?', opts: ['The developer', 'Shared 50/50', 'Solely Vforever', 'Open-source MIT'], ans: 2 }
    ]
};

const STAGE_DEFS = [
    { key: 's1_kyc', num: '01', title: 'Primary KYC & Identity' },
    { key: 's2_bgv', num: '02', title: 'Academic & Gap BGV' },
    { key: 's3_refs', num: '03', title: '3-Person Reference Check' },
    { key: 's4_payroll', num: '04', title: 'Bank, Tax & Payroll' },
    { key: 's5_legal', num: '05', title: '7-Clause Legal & NDA' },
    { key: 's6_quiz', num: '06', title: 'Policy & InfoSec Quiz (100%)' },
    { key: 's7_hardware', num: '07', title: 'Hardware & Workspace Audit' },
    { key: 's8_infosec', num: '08', title: 'InfoSec & GitHub Hardening' },
    { key: 's9_tasks', num: '09', title: 'Pre-Joining Tasks' },
    { key: 's10_orientation', num: '10', title: 'Orientation Call' },
    { key: 's11_clearance', num: '11', title: 'Manager & HR Clearance' },
    { key: 's12_offer', num: '12', title: 'Final Offer & Acceptance' }
];

function createDefaultStageStatuses() {
    const out = {};
    for (const s of STAGE_DEFS) {
        out[s.key] = { status: 'pending', locked: false, skipped: false, adminNote: '', updatedAt: null };
    }
    return out;
}

function createDefaultTasks() {
    return [
        { id: 't_env', title: 'Development Environment Setup Proof', description: 'Install Node.js v18+, Git, VS Code, and submit a screenshot/gist URL showing versions.', required: true, proofUrl: '', note: '', status: 'pending', adminNote: '' },
        { id: 't_git', title: 'GitHub 2FA & SSH Key Verification', description: 'Enable 2FA on GitHub and submit your GitHub profile URL with SSH configured.', required: true, proofUrl: '', note: '', status: 'pending', adminNote: '' },
        { id: 't_intro', title: 'Pre-Joining Intro & Readiness Note', description: 'Submit a short intro note or Loom video URL introducing your stack and readiness.', required: true, proofUrl: '', note: '', status: 'pending', adminNote: '' }
    ];
}

function createDefaultProvisioning() {
    return {
        officialEmail: 'pending',
        githubOrg: 'pending',
        projectRepo: 'pending',
        erpTool: 'pending',
        digitalId: 'pending'
    };
}

function createDefaultAccessControls() {
    return {
        accountState: 'active',
        lockReason: '',
        readOnlyMode: false,
        hiddenTabs: [],
        holdBanner: { text: '', level: 'info' },
        bypassStageGates: false,
        employeePortalMode: 'auto',
        accessExpiresAt: '',
        forceLogoutAt: null
    };
}

function checkEmployeeWriteAllowed(row) {
    const ac = Object.assign(createDefaultAccessControls(), (row && row.access_controls) || {});
    if (ac.accountState && ac.accountState !== 'active') {
        return { allowed: false, message: ac.lockReason || 'Your profile or hiring pipeline is currently locked by Admin.' };
    }
    if (ac.accessExpiresAt && new Date(ac.accessExpiresAt).getTime() <= Date.now()) {
        return { allowed: false, message: 'Your portal access window has expired.' };
    }
    if (ac.readOnlyMode) {
        return { allowed: false, message: 'Profile is in Read-Only mode. Submissions are temporarily frozen by Admin.' };
    }
    return { allowed: true };
}

function mapEmployeeRow(row, includePassword) {
    const mapped = {
        empId: row.emp_id,
        sourceCid: row.source_cid || null,
        fullName: row.full_name,
        role: row.role,
        department: row.department || 'Engineering',
        email: row.email || '',
        phone: row.phone || '',
        city: row.city || '',
        github: row.github || '',
        linkedin: row.linkedin || '',
        portfolio: row.portfolio || '',
        bio: row.bio || '',
        skills: Array.isArray(row.skills) ? row.skills : [],
        reportingManager: row.reporting_manager || '',
        hrCoordinator: row.hr_coordinator || 'Vforever People Desk',
        itLead: row.it_lead || 'Vforever IT Operations',
        joiningDate: row.joining_date || '2026-12-22',
        workMode: row.work_mode || 'Remote',
        compensation: row.compensation || 'Performance-Based Stipend / CTC',
        probationPeriod: row.probation_period || '3 Months',
        noticePeriod: row.notice_period || '30 Days',
        kycLink: row.kyc_link || '',
        kycSubmitted: Boolean(row.kyc_submitted),
        kycRefNote: row.kyc_ref_note || '',
        sequentialLock: row.sequential_lock !== false,
        stageStatuses: Object.assign(createDefaultStageStatuses(), row.stage_statuses || {}),
        kycData: Object.assign({
            externalKycStatus: row.kyc_submitted ? 'submitted' : 'pending',
            manualKycStatus: 'pending'
        }, row.kyc_data || {}),
        bgvData: Object.assign({
            collegeNocNote: 'Pre-Sem Joining — Final exams pending, so College NOC not required at this stage',
            nocRequired: false,
            examDates: []
        }, row.bgv_data || {}),
        payrollData: row.payroll_data || {},
        complianceData: row.compliance_data || {},
        itAuditData: row.it_audit_data || {},
        itProvisioning: Object.assign(createDefaultProvisioning(), row.it_provisioning || {}),
        tasksData: Array.isArray(row.tasks_data) && row.tasks_data.length ? row.tasks_data : createDefaultTasks(),
        orientationData: row.orientation_data || { status: 'none' },
        deferralRequest: row.deferral_request || { status: 'none' },
        offerData: row.offer_data || { issued: false, offerLetterUrl: '', accepted: false },
        erpData: row.erp_data || {},
        accessControls: Object.assign(createDefaultAccessControls(), row.access_controls || {}),
        adminRemarks: row.admin_remarks || '',
        lastUpdated: row.last_updated ? new Date(row.last_updated).toISOString() : null
    };
    if (includePassword) mapped.password = row.password || '';
    return mapped;
}

async function logEmpActivity(pool, empId, actorRole, actorName, action, detail, deviceInfo) {
    try {
        await pool.query(
            `INSERT INTO emp_activity_logs (emp_id, actor_role, actor_name, action, detail, device_info)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [empId || null, actorRole, actorName, action, detail || '', deviceInfo || '']
        );
    } catch (e) {}
}

async function initEmpDb(pool) {
    await pool.query(`
        CREATE TABLE IF NOT EXISTS employees (
            emp_id TEXT PRIMARY KEY,
            password TEXT NOT NULL,
            source_cid TEXT REFERENCES candidates(cid) ON UPDATE CASCADE ON DELETE SET NULL,
            full_name TEXT NOT NULL,
            role TEXT NOT NULL DEFAULT 'Web Developer Intern',
            department TEXT DEFAULT 'Engineering',
            email TEXT DEFAULT '',
            phone TEXT DEFAULT '',
            city TEXT DEFAULT '',
            github TEXT DEFAULT '',
            linkedin TEXT DEFAULT '',
            portfolio TEXT DEFAULT '',
            bio TEXT DEFAULT '',
            skills JSONB DEFAULT '[]'::jsonb,
            reporting_manager TEXT DEFAULT '',
            hr_coordinator TEXT DEFAULT 'Vforever People Desk',
            it_lead TEXT DEFAULT 'Vforever IT Operations',
            joining_date TEXT DEFAULT '2026-12-22',
            work_mode TEXT DEFAULT 'Remote',
            compensation TEXT DEFAULT 'Performance-Based Stipend / CTC',
            probation_period TEXT DEFAULT '3 Months',
            notice_period TEXT DEFAULT '30 Days',
            kyc_link TEXT DEFAULT '',
            kyc_submitted BOOLEAN DEFAULT false,
            kyc_ref_note TEXT DEFAULT '',
            sequential_lock BOOLEAN DEFAULT true,
            stage_statuses JSONB NOT NULL DEFAULT '{}'::jsonb,
            kyc_data JSONB DEFAULT '{}'::jsonb,
            bgv_data JSONB DEFAULT '{}'::jsonb,
            payroll_data JSONB DEFAULT '{}'::jsonb,
            compliance_data JSONB DEFAULT '{}'::jsonb,
            it_audit_data JSONB DEFAULT '{}'::jsonb,
            it_provisioning JSONB DEFAULT '{}'::jsonb,
            tasks_data JSONB DEFAULT '[]'::jsonb,
            orientation_data JSONB DEFAULT '{}'::jsonb,
            deferral_request JSONB DEFAULT '{}'::jsonb,
            offer_data JSONB DEFAULT '{}'::jsonb,
            access_controls JSONB DEFAULT '{}'::jsonb,
            admin_remarks TEXT DEFAULT '',
            last_updated TIMESTAMPTZ DEFAULT NOW()
        );
    `);
    await pool.query(`ALTER TABLE employees ADD COLUMN IF NOT EXISTS access_controls JSONB DEFAULT '{}'::jsonb;`);
    await pool.query(`ALTER TABLE employees ADD COLUMN IF NOT EXISTS erp_data JSONB DEFAULT '{}'::jsonb;`);

    await pool.query(`
        CREATE TABLE IF NOT EXISTS emp_alerts (
            id SERIAL PRIMARY KEY,
            target_emp_id TEXT REFERENCES employees(emp_id) ON UPDATE CASCADE ON DELETE CASCADE,
            sender_name TEXT NOT NULL DEFAULT 'Reporting Manager',
            title TEXT NOT NULL,
            message TEXT NOT NULL,
            stage_key TEXT DEFAULT '',
            created_at TIMESTAMPTZ DEFAULT NOW()
        );
    `);

    await pool.query(`
        CREATE TABLE IF NOT EXISTS emp_alert_responses (
            id SERIAL PRIMARY KEY,
            alert_id INTEGER NOT NULL REFERENCES emp_alerts(id) ON DELETE CASCADE,
            emp_id TEXT NOT NULL REFERENCES employees(emp_id) ON UPDATE CASCADE ON DELETE CASCADE,
            answer TEXT NOT NULL,
            responded_at TIMESTAMPTZ DEFAULT NOW(),
            UNIQUE(alert_id, emp_id)
        );
    `);

    await pool.query(`
        CREATE TABLE IF NOT EXISTS emp_tickets (
            id SERIAL PRIMARY KEY,
            emp_id TEXT NOT NULL REFERENCES employees(emp_id) ON UPDATE CASCADE ON DELETE CASCADE,
            type TEXT NOT NULL CHECK (type IN ('query', 'complaint')),
            subject TEXT NOT NULL,
            message TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved')),
            created_at TIMESTAMPTZ DEFAULT NOW(),
            updated_at TIMESTAMPTZ DEFAULT NOW()
        );
    `);

    await pool.query(`
        CREATE TABLE IF NOT EXISTS emp_ticket_messages (
            id SERIAL PRIMARY KEY,
            ticket_id INTEGER NOT NULL REFERENCES emp_tickets(id) ON DELETE CASCADE,
            sender_role TEXT NOT NULL CHECK (sender_role IN ('admin', 'employee')),
            sender_name TEXT DEFAULT '',
            message TEXT NOT NULL,
            created_at TIMESTAMPTZ DEFAULT NOW()
        );
    `);

    await pool.query(`
        CREATE TABLE IF NOT EXISTS emp_activity_logs (
            id SERIAL PRIMARY KEY,
            emp_id TEXT REFERENCES employees(emp_id) ON UPDATE CASCADE ON DELETE CASCADE,
            actor_role TEXT NOT NULL,
            actor_name TEXT NOT NULL,
            action TEXT NOT NULL,
            detail TEXT DEFAULT '',
            device_info TEXT DEFAULT '',
            created_at TIMESTAMPTZ DEFAULT NOW()
        );
    `);

    await pool.query(`
        CREATE TABLE IF NOT EXISTS emp_portal_config (
            id INTEGER PRIMARY KEY DEFAULT 1,
            config JSONB NOT NULL DEFAULT '{}'::jsonb,
            updated_at TIMESTAMPTZ DEFAULT NOW()
        );
    `);
    await pool.query(
        `INSERT INTO emp_portal_config (id, config) VALUES (1, $1::jsonb) ON CONFLICT (id) DO NOTHING`,
        [JSON.stringify(DEFAULT_EMP_CONFIG)]
    );

    // Seed Shruti Mehra (EMP122601 / HAGJA01) auto-fetching from candidate 101015 if present
    const existingEmp = await pool.query(`SELECT emp_id FROM employees WHERE emp_id = 'EMP122601'`);
    if (existingEmp.rows.length === 0) {
        const candRes = await pool.query(`SELECT * FROM candidates WHERE cid = '101015' LIMIT 1`);
        const src = candRes.rows[0] || {};
        const bgvInit = {
            collegeNocNote: 'Pre-Sem Joining — Final exams pending, so College NOC not required at this stage',
            nocRequired: false,
            resumeUrl: (src.documents && src.documents.resumeUrl) || '',
            collegeIdUrl: (src.documents && src.documents.collegeIdUrl) || '',
            projectDemoUrl: (src.documents && src.documents.projectDemoUrl) || ''
        };
        await pool.query(
            `INSERT INTO employees (
                emp_id, password, source_cid, full_name, role, department,
                email, phone, city, github, linkedin, portfolio, bio, skills,
                reporting_manager, stage_statuses, bgv_data, it_provisioning, tasks_data
            ) VALUES (
                $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19
            ) ON CONFLICT (emp_id) DO NOTHING`,
            [
                'EMP122601',
                'HAGJA01',
                src.cid || null,
                src.full_name || 'Shruti Mehra',
                src.role || 'Web Developer Intern',
                'Engineering',
                src.email || '',
                src.phone || '',
                src.city || '',
                src.github || '',
                src.linkedin || '',
                src.portfolio || '',
                src.bio || '',
                JSON.stringify(Array.isArray(src.skills) ? src.skills : []),
                src.product_manager || 'Vforever Engineering Lead',
                JSON.stringify(createDefaultStageStatuses()),
                JSON.stringify(bgvInit),
                JSON.stringify(createDefaultProvisioning()),
                JSON.stringify(createDefaultTasks())
            ]
        );
        await logEmpActivity(pool, 'EMP122601', 'system', 'System', 'Employee Seeded', 'Initialized EMP122601 (Shruti Mehra) from candidate 101015', '');
    }
}

async function attachEmpTicketMessages(pool, ticketRows) {
    if (!ticketRows.length) return [];
    const ids = ticketRows.map((t) => t.id);
    const msgsRes = await pool.query(
        `SELECT * FROM emp_ticket_messages WHERE ticket_id = ANY($1::int[]) ORDER BY created_at ASC, id ASC`,
        [ids]
    );
    const byTicket = {};
    for (const m of msgsRes.rows) {
        if (!byTicket[m.ticket_id]) byTicket[m.ticket_id] = [];
        byTicket[m.ticket_id].push({
            id: m.id,
            ticketId: m.ticket_id,
            senderRole: m.sender_role,
            senderName: m.sender_name,
            message: m.message,
            createdAt: m.created_at ? new Date(m.created_at).toISOString() : null
        });
    }
    return ticketRows.map((t) => ({
        id: t.id,
        empId: t.emp_id,
        employeeName: t.employee_name || undefined,
        type: t.type,
        subject: t.subject,
        message: t.message,
        status: t.status,
        messages: byTicket[t.id] || [],
        createdAt: t.created_at ? new Date(t.created_at).toISOString() : null,
        updatedAt: t.updated_at ? new Date(t.updated_at).toISOString() : null
    }));
}

function registerEmpRoutes(app, pool, requireAdmin, adminAuth) {
    app.post('/api/emp/login', async (req, res) => {
        try {
            const empId = String(req.body.empId || '').trim();
            const password = String(req.body.password || '').trim();
            const { ADMIN_ID, ADMIN_PASS, ADMIN_TOKEN } = adminAuth;

            if (ADMIN_ID && ADMIN_PASS && empId.toLowerCase() === ADMIN_ID.toLowerCase() && password === ADMIN_PASS) {
                return res.json({ role: 'admin', token: ADMIN_TOKEN });
            }

            const result = await pool.query('SELECT * FROM employees WHERE LOWER(emp_id) = LOWER($1)', [empId]);
            if (result.rows.length === 0) {
                return res.status(401).json({ error: 'EMP_NOT_FOUND', message: 'Invalid Employee ID or Password.' });
            }
            const row = result.rows[0];
            if (row.password !== password) {
                return res.status(401).json({ error: 'INVALID_PASSWORD', message: 'The password entered is incorrect.' });
            }
            const device = String(req.headers['user-agent'] || '').slice(0, 120);
            await logEmpActivity(pool, row.emp_id, 'employee', row.full_name, 'Signed In', 'Employee workspace login', device);
            res.json({ role: 'employee', employee: mapEmployeeRow(row, false) });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    app.get('/api/emp/config', async (req, res) => {
        try {
            const cfgRes = await pool.query('SELECT config FROM emp_portal_config WHERE id = 1');
            const cfg = Object.assign({}, DEFAULT_EMP_CONFIG, cfgRes.rows[0] ? cfgRes.rows[0].config : {});
            res.json({ config: cfg, stageDefs: STAGE_DEFS });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    app.get('/api/emp/me/:empId', async (req, res) => {
        try {
            const { empId } = req.params;
            const empRes = await pool.query('SELECT * FROM employees WHERE emp_id = $1', [empId]);
            if (empRes.rows.length === 0) return res.status(404).json({ error: 'Employee not found' });
            const emp = mapEmployeeRow(empRes.rows[0], false);

            const alertsRes = await pool.query(
                `SELECT a.* FROM emp_alerts a
                 LEFT JOIN emp_alert_responses r ON r.alert_id = a.id AND r.emp_id = $1
                 WHERE (a.target_emp_id IS NULL OR a.target_emp_id = $1) AND r.id IS NULL
                 ORDER BY a.created_at ASC`,
                [empId]
            );
            const ticketsRes = await pool.query('SELECT * FROM emp_tickets WHERE emp_id = $1 ORDER BY created_at DESC', [empId]);
            const logsRes = await pool.query('SELECT * FROM emp_activity_logs WHERE emp_id = $1 ORDER BY created_at DESC LIMIT 20', [empId]);

            res.json({
                employee: emp,
                alerts: alertsRes.rows.map((a) => ({
                    id: a.id,
                    senderName: a.sender_name,
                    title: a.title,
                    message: a.message,
                    stageKey: a.stage_key || '',
                    createdAt: a.created_at ? new Date(a.created_at).toISOString() : null
                })),
                tickets: await attachEmpTicketMessages(pool, ticketsRes.rows),
                logs: logsRes.rows.map((l) => ({
                    id: l.id,
                    actorRole: l.actor_role,
                    actorName: l.actor_name,
                    action: l.action,
                    detail: l.detail,
                    createdAt: l.created_at ? new Date(l.created_at).toISOString() : null
                }))
            });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    app.put('/api/emp/me/:empId', async (req, res) => {
        try {
            const { empId } = req.params;
            const b = req.body || {};
            const curRes = await pool.query('SELECT * FROM employees WHERE emp_id = $1', [empId]);
            if (curRes.rows.length === 0) return res.status(404).json({ error: 'Employee not found' });
            const cur = curRes.rows[0];
            const writeCheck = checkEmployeeWriteAllowed(cur);
            if (!writeCheck.allowed) return res.status(403).json({ error: 'ACCESS_RESTRICTED', message: writeCheck.message });
            const nextStages = Object.assign(createDefaultStageStatuses(), cur.stage_statuses || {});
            const nowIso = new Date().toISOString();

            if (b.submitStage && nextStages[b.submitStage]) {
                if (nextStages[b.submitStage].status !== 'verified' && nextStages[b.submitStage].status !== 'skipped') {
                    nextStages[b.submitStage] = Object.assign({}, nextStages[b.submitStage], { status: 'submitted', updatedAt: nowIso });
                }
            }

            const result = await pool.query(
                `UPDATE employees SET
                    email = COALESCE($2, email),
                    phone = COALESCE($3, phone),
                    city = COALESCE($4, city),
                    github = COALESCE($5, github),
                    linkedin = COALESCE($6, linkedin),
                    portfolio = COALESCE($7, portfolio),
                    bio = COALESCE($8, bio),
                    kyc_submitted = COALESCE($9, kyc_submitted),
                    kyc_ref_note = COALESCE($10, kyc_ref_note),
                    kyc_data = COALESCE($11::jsonb, kyc_data),
                    bgv_data = COALESCE($12::jsonb, bgv_data),
                    payroll_data = COALESCE($13::jsonb, payroll_data),
                    compliance_data = COALESCE($14::jsonb, compliance_data),
                    it_audit_data = COALESCE($15::jsonb, it_audit_data),
                    tasks_data = COALESCE($16::jsonb, tasks_data),
                    offer_data = COALESCE($17::jsonb, offer_data),
                    stage_statuses = $18::jsonb,
                    erp_data = COALESCE($19::jsonb, erp_data),
                    last_updated = NOW()
                WHERE emp_id = $1
                RETURNING *`,
                [
                    empId,
                    b.email !== undefined ? b.email : null,
                    b.phone !== undefined ? b.phone : null,
                    b.city !== undefined ? b.city : null,
                    b.github !== undefined ? b.github : null,
                    b.linkedin !== undefined ? b.linkedin : null,
                    b.portfolio !== undefined ? b.portfolio : null,
                    b.bio !== undefined ? b.bio : null,
                    b.kycSubmitted !== undefined ? Boolean(b.kycSubmitted) : null,
                    b.kycRefNote !== undefined ? b.kycRefNote : null,
                    b.kycData ? JSON.stringify(b.kycData) : null,
                    b.bgvData ? JSON.stringify(b.bgvData) : null,
                    b.payrollData ? JSON.stringify(b.payrollData) : null,
                    b.complianceData ? JSON.stringify(b.complianceData) : null,
                    b.itAuditData ? JSON.stringify(b.itAuditData) : null,
                    b.tasksData ? JSON.stringify(b.tasksData) : null,
                    b.offerData ? JSON.stringify(b.offerData) : null,
                    JSON.stringify(nextStages),
                    b.erpData ? JSON.stringify(b.erpData) : null
                ]
            );
            const device = String(req.headers['user-agent'] || '').slice(0, 120);
            if (b.activityAction) {
                await logEmpActivity(pool, empId, 'employee', cur.full_name, b.activityAction, b.activityDetail || '', device);
            }
            res.json({ employee: mapEmployeeRow(result.rows[0], false) });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    app.post('/api/emp/quiz/:empId', async (req, res) => {
        try {
            const { empId } = req.params;
            const answers = req.body.answers || {};
            const cfgRes = await pool.query('SELECT config FROM emp_portal_config WHERE id = 1');
            const cfg = Object.assign({}, DEFAULT_EMP_CONFIG, cfgRes.rows[0] ? cfgRes.rows[0].config : {});
            const quiz = cfg.quiz || [];
            let correct = 0;
            for (const q of quiz) {
                if (Number(answers[q.id]) === Number(q.ans)) correct++;
            }
            const passed = quiz.length > 0 && correct === quiz.length;

            const curRes = await pool.query('SELECT full_name, compliance_data, stage_statuses, access_controls FROM employees WHERE emp_id = $1', [empId]);
            if (curRes.rows.length === 0) return res.status(404).json({ error: 'Employee not found' });
            const cur = curRes.rows[0];
            const writeCheck = checkEmployeeWriteAllowed(cur);
            if (!writeCheck.allowed) return res.status(403).json({ error: 'ACCESS_RESTRICTED', message: writeCheck.message });
            const compData = Object.assign({}, cur.compliance_data || {}, {
                quizScore: correct,
                quizTotal: quiz.length,
                quizPassed: passed,
                quizAttemptedAt: new Date().toISOString()
            });
            const stages = Object.assign(createDefaultStageStatuses(), cur.stage_statuses || {});
            if (passed) {
                stages.s6_quiz = Object.assign({}, stages.s6_quiz, { status: 'verified', updatedAt: new Date().toISOString() });
            }
            const updated = await pool.query(
                `UPDATE employees SET compliance_data = $2::jsonb, stage_statuses = $3::jsonb, last_updated = NOW() WHERE emp_id = $1 RETURNING *`,
                [empId, JSON.stringify(compData), JSON.stringify(stages)]
            );
            await logEmpActivity(pool, empId, 'employee', cur.full_name, passed ? 'Passed Compliance Quiz (100%)' : 'Attempted Compliance Quiz', `${correct}/${quiz.length} correct`, String(req.headers['user-agent'] || '').slice(0, 120));
            res.json({ passed, correct, total: quiz.length, employee: mapEmployeeRow(updated.rows[0], false) });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    app.post('/api/emp/orientation/request', async (req, res) => {
        try {
            const empId = String(req.body.empId || '').trim();
            const scheduledDate = String(req.body.scheduledDate || '').trim();
            const scheduledTime = String(req.body.scheduledTime || '').trim();
            if (!empId || !scheduledDate || !scheduledTime) return res.status(400).json({ error: 'empId, date, and time are required.' });
            const curRes = await pool.query('SELECT full_name, orientation_data, stage_statuses, access_controls FROM employees WHERE emp_id = $1', [empId]);
            if (curRes.rows.length === 0) return res.status(404).json({ error: 'Employee not found' });
            const cur = curRes.rows[0];
            const writeCheck = checkEmployeeWriteAllowed(cur);
            if (!writeCheck.allowed) return res.status(403).json({ error: 'ACCESS_RESTRICTED', message: writeCheck.message });
            const orient = Object.assign({}, cur.orientation_data || {}, {
                scheduledDate,
                scheduledTime,
                status: 'under_review',
                updatedAt: new Date().toISOString()
            });
            const stages = Object.assign(createDefaultStageStatuses(), cur.stage_statuses || {});
            stages.s10_orientation = Object.assign({}, stages.s10_orientation, { status: 'submitted', updatedAt: new Date().toISOString() });
            const updated = await pool.query(
                `UPDATE employees SET orientation_data = $2::jsonb, stage_statuses = $3::jsonb, last_updated = NOW() WHERE emp_id = $1 RETURNING *`,
                [empId, JSON.stringify(orient), JSON.stringify(stages)]
            );
            await logEmpActivity(pool, empId, 'employee', cur.full_name, 'Requested Orientation Call', `${scheduledDate} at ${scheduledTime}`, '');
            res.json({ employee: mapEmployeeRow(updated.rows[0], false) });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    app.post('/api/emp/deferral/:empId', async (req, res) => {
        try {
            const { empId } = req.params;
            const requestedDate = String(req.body.requestedDate || '').trim();
            const reason = String(req.body.reason || '').trim();
            if (!requestedDate || !reason) return res.status(400).json({ error: 'Proposed date and reason are required.' });
            const curRes = await pool.query('SELECT full_name, access_controls FROM employees WHERE emp_id = $1', [empId]);
            if (curRes.rows.length === 0) return res.status(404).json({ error: 'Employee not found' });
            const writeCheck = checkEmployeeWriteAllowed(curRes.rows[0]);
            if (!writeCheck.allowed) return res.status(403).json({ error: 'ACCESS_RESTRICTED', message: writeCheck.message });
            const def = { requestedDate, reason, status: 'pending', adminNote: '', requestedAt: new Date().toISOString() };
            const updated = await pool.query(
                `UPDATE employees SET deferral_request = $2::jsonb, last_updated = NOW() WHERE emp_id = $1 RETURNING *`,
                [empId, JSON.stringify(def)]
            );
            await logEmpActivity(pool, empId, 'employee', curRes.rows[0].full_name, 'Joining Date Extension Requested', `Proposed ${requestedDate}: ${reason}`, '');
            res.json({ employee: mapEmployeeRow(updated.rows[0], false) });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    app.post('/api/emp/alerts/:id/respond', async (req, res) => {
        try {
            const alertId = Number(req.params.id);
            const empId = String(req.body.empId || '').trim();
            const answer = String(req.body.answer || '').trim();
            if (!empId || !answer) return res.status(400).json({ error: 'empId and answer are required.' });
            await pool.query(
                `INSERT INTO emp_alert_responses (alert_id, emp_id, answer, responded_at)
                 VALUES ($1, $2, $3, NOW())
                 ON CONFLICT (alert_id, emp_id) DO UPDATE SET answer = EXCLUDED.answer, responded_at = NOW()`,
                [alertId, empId, answer]
            );
            await logEmpActivity(pool, empId, 'employee', empId, 'Responded to Mandatory Alert', answer, '');
            res.json({ ok: true });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    app.post('/api/emp/tickets', async (req, res) => {
        try {
            const empId = String(req.body.empId || '').trim();
            const type = req.body.type === 'complaint' ? 'complaint' : 'query';
            const subject = String(req.body.subject || '').trim();
            const message = String(req.body.message || '').trim();
            if (!empId || !subject || !message) return res.status(400).json({ error: 'empId, subject, and message are required.' });
            const result = await pool.query(
                `INSERT INTO emp_tickets (emp_id, type, subject, message) VALUES ($1, $2, $3, $4) RETURNING *`,
                [empId, type, subject, message]
            );
            const [ticket] = await attachEmpTicketMessages(pool, result.rows);
            res.status(201).json({ ticket });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    app.post('/api/emp/tickets/:id/reply', async (req, res) => {
        try {
            const id = Number(req.params.id);
            const empId = String(req.body.empId || '').trim();
            const message = String(req.body.message || '').trim();
            if (!empId || !message) return res.status(400).json({ error: 'empId and reply message are required.' });
            const tRes = await pool.query(
                `SELECT t.*, e.full_name AS employee_name FROM emp_tickets t JOIN employees e ON t.emp_id = e.emp_id WHERE t.id = $1 AND t.emp_id = $2`,
                [id, empId]
            );
            if (tRes.rows.length === 0) return res.status(404).json({ error: 'Ticket not found' });
            if (tRes.rows[0].status === 'resolved') return res.status(400).json({ error: 'Ticket is resolved.' });
            await pool.query(
                `INSERT INTO emp_ticket_messages (ticket_id, sender_role, sender_name, message) VALUES ($1, 'employee', $2, $3)`,
                [id, tRes.rows[0].employee_name || empId, message]
            );
            await pool.query(`UPDATE emp_tickets SET updated_at = NOW() WHERE id = $1`, [id]);
            const [ticket] = await attachEmpTicketMessages(pool, tRes.rows);
            res.status(201).json({ ticket });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    // ---------------- UNIFIED ADMIN /emp ENDPOINTS ----------------
    app.get('/api/admin/emp/overview', requireAdmin, async (req, res) => {
        try {
            const empsRes = await pool.query(`SELECT * FROM employees ORDER BY emp_id ASC`);
            const alertsRes = await pool.query(`
                SELECT a.*, e.full_name AS target_name
                FROM emp_alerts a
                LEFT JOIN employees e ON a.target_emp_id = e.emp_id
                ORDER BY a.created_at DESC
            `);
            const respRes = await pool.query(`
                SELECT r.*, e.full_name AS employee_name
                FROM emp_alert_responses r
                JOIN employees e ON r.emp_id = e.emp_id
                ORDER BY r.responded_at DESC
            `);
            const respByAlert = {};
            for (const r of respRes.rows) {
                if (!respByAlert[r.alert_id]) respByAlert[r.alert_id] = [];
                respByAlert[r.alert_id].push({
                    id: r.id,
                    empId: r.emp_id,
                    employeeName: r.employee_name,
                    answer: r.answer,
                    respondedAt: r.responded_at ? new Date(r.responded_at).toISOString() : null
                });
            }
            const ticketsRes = await pool.query(`
                SELECT t.*, e.full_name AS employee_name
                FROM emp_tickets t
                JOIN employees e ON t.emp_id = e.emp_id
                ORDER BY t.created_at DESC
            `);
            const logsRes = await pool.query(`SELECT * FROM emp_activity_logs ORDER BY created_at DESC LIMIT 60`);
            const cfgRes = await pool.query(`SELECT config FROM emp_portal_config WHERE id = 1`);
            const empConfig = Object.assign({}, DEFAULT_EMP_CONFIG, cfgRes.rows[0] ? cfgRes.rows[0].config : {});

            res.json({
                employees: empsRes.rows.map((r) => mapEmployeeRow(r, true)),
                empAlerts: alertsRes.rows.map((a) => ({
                    id: a.id,
                    targetEmpId: a.target_emp_id || null,
                    targetName: a.target_name || null,
                    senderName: a.sender_name,
                    title: a.title,
                    message: a.message,
                    stageKey: a.stage_key || '',
                    createdAt: a.created_at ? new Date(a.created_at).toISOString() : null,
                    responses: respByAlert[a.id] || []
                })),
                empTickets: await attachEmpTicketMessages(pool, ticketsRes.rows),
                activityLogs: logsRes.rows.map((l) => ({
                    id: l.id,
                    empId: l.emp_id,
                    actorRole: l.actor_role,
                    actorName: l.actor_name,
                    action: l.action,
                    detail: l.detail,
                    deviceInfo: l.device_info,
                    createdAt: l.created_at ? new Date(l.created_at).toISOString() : null
                })),
                empConfig,
                stageDefs: STAGE_DEFS
            });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    app.post('/api/admin/emp/employees', requireAdmin, async (req, res) => {
        try {
            const b = req.body || {};
            const empId = String(b.empId || '').trim();
            const password = String(b.password || '').trim();
            const fullName = String(b.fullName || '').trim();
            if (!empId || !password || !fullName) return res.status(400).json({ error: 'empId, password, and fullName are required.' });

            const clash = await pool.query('SELECT emp_id FROM employees WHERE emp_id = $1', [empId]);
            if (clash.rows.length > 0) return res.status(409).json({ error: 'Employee ID already exists.' });

            let src = {};
            if (b.sourceCid) {
                const cRes = await pool.query('SELECT * FROM candidates WHERE cid = $1 LIMIT 1', [String(b.sourceCid).trim()]);
                if (cRes.rows[0]) src = cRes.rows[0];
            }

            const result = await pool.query(
                `INSERT INTO employees (
                    emp_id, password, source_cid, full_name, role, department,
                    email, phone, city, github, linkedin, portfolio, bio, skills,
                    reporting_manager, joining_date, kyc_link, stage_statuses, bgv_data, it_provisioning, tasks_data
                ) VALUES (
                    $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21
                ) RETURNING *`,
                [
                    empId,
                    password,
                    src.cid || null,
                    fullName,
                    b.role || src.role || 'Web Developer Intern',
                    b.department || 'Engineering',
                    b.email || src.email || '',
                    b.phone || src.phone || '',
                    b.city || src.city || '',
                    src.github || '',
                    src.linkedin || '',
                    src.portfolio || '',
                    src.bio || '',
                    JSON.stringify(Array.isArray(src.skills) ? src.skills : []),
                    b.reportingManager || src.product_manager || 'Vforever Engineering Lead',
                    b.joiningDate || '2026-12-22',
                    b.kycLink || '',
                    JSON.stringify(createDefaultStageStatuses()),
                    JSON.stringify({ collegeNocNote: 'Pre-Sem Joining — Final exams pending, so College NOC not required at this stage', nocRequired: false }),
                    JSON.stringify(createDefaultProvisioning()),
                    JSON.stringify(createDefaultTasks())
                ]
            );
            await logEmpActivity(pool, empId, 'admin', 'Admin', 'Created Employee', `Added ${fullName} (${empId})`, '');
            res.status(201).json({ employee: mapEmployeeRow(result.rows[0], true) });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    app.put('/api/admin/emp/employees/:empId', requireAdmin, async (req, res) => {
        const client = await pool.connect();
        try {
            const currentId = req.params.empId;
            const b = req.body || {};
            const newEmpId = b.newEmpId !== undefined ? String(b.newEmpId).trim() : currentId;
            if (!newEmpId) return res.status(400).json({ error: 'Employee ID cannot be empty.' });

            await client.query('BEGIN');
            if (newEmpId !== currentId) {
                const clash = await client.query('SELECT emp_id FROM employees WHERE emp_id = $1', [newEmpId]);
                if (clash.rows.length > 0) {
                    await client.query('ROLLBACK');
                    return res.status(409).json({ error: 'Target Employee ID already exists.' });
                }
            }
            const passVal = b.password !== undefined && String(b.password).trim() !== '' ? String(b.password).trim() : null;
            const result = await client.query(
                `UPDATE employees SET
                    emp_id = $2,
                    password = COALESCE($3, password),
                    full_name = COALESCE($4, full_name),
                    role = COALESCE($5, role),
                    department = COALESCE($6, department),
                    reporting_manager = COALESCE($7, reporting_manager),
                    hr_coordinator = COALESCE($8, hr_coordinator),
                    it_lead = COALESCE($9, it_lead),
                    joining_date = COALESCE($10, joining_date),
                    work_mode = COALESCE($11, work_mode),
                    compensation = COALESCE($12, compensation),
                    probation_period = COALESCE($13, probation_period),
                    notice_period = COALESCE($14, notice_period),
                    kyc_link = COALESCE($15, kyc_link),
                    sequential_lock = COALESCE($16, sequential_lock),
                    stage_statuses = COALESCE($17::jsonb, stage_statuses),
                    it_provisioning = COALESCE($18::jsonb, it_provisioning),
                    tasks_data = COALESCE($19::jsonb, tasks_data),
                    orientation_data = COALESCE($20::jsonb, orientation_data),
                    deferral_request = COALESCE($21::jsonb, deferral_request),
                    offer_data = COALESCE($22::jsonb, offer_data),
                    admin_remarks = COALESCE($23, admin_remarks),
                    bgv_data = COALESCE($24::jsonb, bgv_data),
                    kyc_data = COALESCE($25::jsonb, kyc_data),
                    payroll_data = COALESCE($26::jsonb, payroll_data),
                    compliance_data = COALESCE($27::jsonb, compliance_data),
                    it_audit_data = COALESCE($28::jsonb, it_audit_data),
                    email = COALESCE($29, email),
                    phone = COALESCE($30, phone),
                    city = COALESCE($31, city),
                    kyc_submitted = COALESCE($32, kyc_submitted),
                    kyc_ref_note = COALESCE($33, kyc_ref_note),
                    access_controls = COALESCE($34::jsonb, access_controls),
                    erp_data = COALESCE($35::jsonb, erp_data),
                    last_updated = NOW()
                WHERE emp_id = $1
                RETURNING *`,
                [
                    currentId,
                    newEmpId,
                    passVal,
                    b.fullName !== undefined ? b.fullName : null,
                    b.role !== undefined ? b.role : null,
                    b.department !== undefined ? b.department : null,
                    b.reportingManager !== undefined ? b.reportingManager : null,
                    b.hrCoordinator !== undefined ? b.hrCoordinator : null,
                    b.itLead !== undefined ? b.itLead : null,
                    b.joiningDate !== undefined ? b.joiningDate : null,
                    b.workMode !== undefined ? b.workMode : null,
                    b.compensation !== undefined ? b.compensation : null,
                    b.probationPeriod !== undefined ? b.probationPeriod : null,
                    b.noticePeriod !== undefined ? b.noticePeriod : null,
                    b.kycLink !== undefined ? b.kycLink : null,
                    b.sequentialLock !== undefined ? Boolean(b.sequentialLock) : null,
                    b.stageStatuses ? JSON.stringify(b.stageStatuses) : null,
                    b.itProvisioning ? JSON.stringify(b.itProvisioning) : null,
                    b.tasksData ? JSON.stringify(b.tasksData) : null,
                    b.orientationData ? JSON.stringify(b.orientationData) : null,
                    b.deferralRequest ? JSON.stringify(b.deferralRequest) : null,
                    b.offerData ? JSON.stringify(b.offerData) : null,
                    b.adminRemarks !== undefined ? b.adminRemarks : null,
                    b.bgvData ? JSON.stringify(b.bgvData) : null,
                    b.kycData ? JSON.stringify(b.kycData) : null,
                    b.payrollData ? JSON.stringify(b.payrollData) : null,
                    b.complianceData ? JSON.stringify(b.complianceData) : null,
                    b.itAuditData ? JSON.stringify(b.itAuditData) : null,
                    b.email !== undefined ? b.email : null,
                    b.phone !== undefined ? b.phone : null,
                    b.city !== undefined ? b.city : null,
                    b.kycSubmitted !== undefined ? Boolean(b.kycSubmitted) : null,
                    b.kycRefNote !== undefined ? b.kycRefNote : null,
                    b.accessControls ? JSON.stringify(b.accessControls) : null,
                    b.erpData ? JSON.stringify(b.erpData) : null
                ]
            );
            if (result.rows.length === 0) {
                await client.query('ROLLBACK');
                return res.status(404).json({ error: 'Employee not found' });
            }
            await client.query('COMMIT');
            await logEmpActivity(pool, newEmpId, 'admin', 'Admin', b.adminAction || 'Updated Employee Record', b.adminDetail || '', '');
            res.json({ employee: mapEmployeeRow(result.rows[0], true) });
        } catch (err) {
            await client.query('ROLLBACK');
            res.status(500).json({ error: err.message });
        } finally {
            client.release();
        }
    });

    app.delete('/api/admin/emp/employees/:empId', requireAdmin, async (req, res) => {
        try {
            const { empId } = req.params;
            const r = await pool.query('DELETE FROM employees WHERE emp_id = $1 RETURNING emp_id', [empId]);
            if (r.rows.length === 0) return res.status(404).json({ error: 'Employee not found' });
            res.json({ deleted: true });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    app.post('/api/admin/emp/nudge', requireAdmin, async (req, res) => {
        try {
            const b = req.body || {};
            const targetEmpId = b.targetEmpId && String(b.targetEmpId).trim() ? String(b.targetEmpId).trim() : null;
            const senderName = String(b.senderName || 'Reporting Manager').trim();
            const title = String(b.title || '').trim();
            const message = String(b.message || '').trim();
            const stageKey = String(b.stageKey || '').trim();
            if (!title || !message) return res.status(400).json({ error: 'Title and message are required.' });
            const r = await pool.query(
                `INSERT INTO emp_alerts (target_emp_id, sender_name, title, message, stage_key) VALUES ($1, $2, $3, $4, $5) RETURNING *`,
                [targetEmpId, senderName, title, message, stageKey]
            );
            await logEmpActivity(pool, targetEmpId, 'admin', senderName, 'Sent Nudge / Alert', title, '');
            res.status(201).json({ alert: r.rows[0] });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    app.delete('/api/admin/emp/alerts/:id', requireAdmin, async (req, res) => {
        try {
            await pool.query('DELETE FROM emp_alerts WHERE id = $1', [Number(req.params.id)]);
            res.json({ deleted: true });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    app.put('/api/admin/emp/tickets/:id', requireAdmin, async (req, res) => {
        try {
            const id = Number(req.params.id);
            const { status, adminReply } = req.body || {};
            const replyText = adminReply !== undefined ? String(adminReply).trim() : '';
            const r = await pool.query(
                `UPDATE emp_tickets SET status = COALESCE($2, status), updated_at = NOW() WHERE id = $1 RETURNING *`,
                [id, status || null]
            );
            if (r.rows.length === 0) return res.status(404).json({ error: 'Ticket not found' });
            if (replyText) {
                await pool.query(
                    `INSERT INTO emp_ticket_messages (ticket_id, sender_role, sender_name, message) VALUES ($1, 'admin', 'People Operations', $2)`,
                    [id, replyText]
                );
            }
            const [ticket] = await attachEmpTicketMessages(pool, r.rows);
            res.json({ ticket });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    app.delete('/api/admin/emp/tickets/:id', requireAdmin, async (req, res) => {
        try {
            await pool.query('DELETE FROM emp_tickets WHERE id = $1', [Number(req.params.id)]);
            res.json({ deleted: true });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });

    app.put('/api/admin/emp/config', requireAdmin, async (req, res) => {
        try {
            const b = req.body || {};
            const curRes = await pool.query('SELECT config FROM emp_portal_config WHERE id = 1');
            const cur = Object.assign({}, DEFAULT_EMP_CONFIG, curRes.rows[0] ? curRes.rows[0].config : {});
            const updated = {
                brandName: b.brandName !== undefined ? String(b.brandName) : cur.brandName,
                portalTitle: b.portalTitle !== undefined ? String(b.portalTitle) : cur.portalTitle,
                announcementBanner: b.announcementBanner !== undefined ? String(b.announcementBanner) : cur.announcementBanner,
                clauses: Array.isArray(b.clauses) ? b.clauses : cur.clauses,
                quiz: Array.isArray(b.quiz) ? b.quiz : cur.quiz
            };
            await pool.query(
                `INSERT INTO emp_portal_config (id, config, updated_at) VALUES (1, $1::jsonb, NOW())
                 ON CONFLICT (id) DO UPDATE SET config = EXCLUDED.config, updated_at = NOW()`,
                [JSON.stringify(updated)]
            );
            await logEmpActivity(pool, null, 'admin', 'Admin', 'Updated /emp Portal CMS', 'Updated policies, quiz, or branding', '');
            res.json({ config: updated });
        } catch (err) {
            res.status(500).json({ error: err.message });
        }
    });
}

module.exports = { initEmpDb, registerEmpRoutes };
