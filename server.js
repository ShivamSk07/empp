const fs = require('fs');
const path = require('path');
const express = require('express');
const { Pool } = require('pg');
const { SEED_CANDIDATES, SEED_SLOTS } = require('./seedData');
const { initEmpDb, registerEmpRoutes } = require('./empRoutes');

// Lightweight .env loader
try {
    const envPath = path.join(__dirname, '.env');
    if (fs.existsSync(envPath)) {
        const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
        for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed || trimmed.startsWith('#')) continue;
            const eq = trimmed.indexOf('=');
            if (eq > 0) {
                const key = trimmed.slice(0, eq).trim();
                const val = trimmed.slice(eq + 1).trim();
                if (!process.env[key]) process.env[key] = val;
            }
        }
    }
} catch (e) {}

const PORT = Number(process.env.PORT || 3000);
const DATABASE_URL = process.env.DATABASE_URL;
const ADMIN_ID = String(process.env.ADMIN_ID || '').trim();
const ADMIN_PASS = String(process.env.ADMIN_PASS || '').trim();
const ADMIN_TOKEN = String(process.env.ADMIN_TOKEN || '').trim();

const pool = new Pool({
    connectionString: DATABASE_URL,
    ssl: { rejectUnauthorized: false }
});

const app = express();
app.use(express.json({ limit: '6mb' }));
app.use(express.static(path.join(__dirname, 'public')));

app.get(['/hiring', '/hiring/'], (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'hiring', 'index.html'));
});

app.get(['/emp', '/emp/'], (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'emp', 'index.html'));
});

app.get('/', (req, res) => {
    res.status(404).send('Vforever Main Site — Visit /hiring for the Talent & Hiring Portal.');
});

const DEFAULT_PORTAL_SETTINGS = {
    brandName: 'Vforever',
    portalTitle: 'Candidate Portal',
    loginTitle: 'Candidate Sign In',
    loginSubtitle: 'Sign in with your Candidate ID to track your Round 2 status, book an interview slot, and manage your profile.',
    announcementBanner: '',
    round2Instructions: 'Select an available 1-hour slot below. Your meeting link will appear here once confirmed by the Hiring Team.',
    supportNote: 'Need help with scheduling, documents, or technical setup? Submit a query or complaint below.',
    footerNote: 'Vforever Talent & Hiring Portal'
};

function mapCandidateRow(row, includePassword) {
    const mapped = {
        cid: row.cid,
        fullName: row.full_name,
        role: row.role,
        calibratedGpa: Number(row.calibrated_gpa),
        grade: row.grade,
        practicalGpa: Number(row.practical_gpa),
        email: row.email || '',
        phone: row.phone || '',
        city: row.city || '',
        github: row.github || '',
        linkedin: row.linkedin || '',
        portfolio: row.portfolio || '',
        bio: row.bio || '',
        skills: Array.isArray(row.skills) ? row.skills : [],
        readiness: row.readiness || {},
        avatarDataUrl: row.avatar_data_url || '',
        envChecklist: row.env_checklist || {},
        availabilityPref: row.availability_pref || {},
        availabilityLog: Array.isArray(row.availability_log) ? row.availability_log : [],
        completedModules: Array.isArray(row.completed_modules) ? row.completed_modules : [],
        simBaseline: row.sim_baseline || {},
        simState: row.sim_state || row.sim_baseline || {},
        chatHistory: Array.isArray(row.chat_history) ? row.chat_history : [],
        topPriorities: Array.isArray(row.top_priorities) ? row.top_priorities : [],
        round2Focus: Array.isArray(row.round2_focus) ? row.round2_focus : [],
        parameters: Array.isArray(row.parameters) ? row.parameters : [],
        learningModules: Array.isArray(row.learning_modules) ? row.learning_modules : [],
        round1Status: row.round1_status || 'Cleared',
        round2Status: row.round2_status || 'Yet to Schedule',
        round3Status: row.round3_status || 'Upcoming',
        offerStatus: row.offer_status || 'Pending',
        adminRemarks: row.admin_remarks || '',
        round1CompletedAt: row.round1_completed_at ? new Date(row.round1_completed_at).toISOString() : '2026-12-02T18:00:00+05:30',
        round2DeadlineAt: row.round2_deadline_at ? new Date(row.round2_deadline_at).toISOString() : '2026-12-14T23:59:59+05:30',
        documents: row.documents || {},
        profileStatus: row.profile_status || 'incomplete',
        productManager: row.product_manager || '',
        lastUpdated: row.last_updated ? new Date(row.last_updated).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''
    };
    if (includePassword) {
        mapped.password = row.password || '';
    }
    return mapped;
}

function mapSlotRow(row) {
    return {
        id: row.id,
        slotDate: row.slot_date,
        slotLabel: row.slot_label,
        timeWindow: row.time_window,
        interviewer: row.interviewer || 'Vforever Tech Panel',
        meetingLink: row.meeting_link || '',
        bookedByCid: row.booked_by_cid || null,
        bookedByName: row.booked_by_name || null,
        bookedAt: row.booked_at ? new Date(row.booked_at).toISOString() : null
    };
}

function mapTicketRow(row, messages) {
    return {
        id: row.id,
        cid: row.cid,
        candidateName: row.candidate_name || undefined,
        type: row.type,
        subject: row.subject,
        message: row.message,
        status: row.status,
        adminReply: row.admin_reply || '',
        messages: Array.isArray(messages) ? messages : [],
        repliedAt: row.replied_at ? new Date(row.replied_at).toISOString() : null,
        createdAt: row.created_at ? new Date(row.created_at).toISOString() : null,
        updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null
    };
}

function mapInterviewRow(row) {
    return {
        id: row.id,
        cid: row.cid,
        candidateName: row.candidate_name || undefined,
        scheduledDate: row.scheduled_date,
        scheduledTime: row.scheduled_time,
        interviewer: row.interviewer || 'Vforever Tech Panel',
        meetingLink: row.meeting_link || '',
        status: row.status,
        requestedBy: row.requested_by || 'candidate',
        adminNote: row.admin_note || '',
        updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null
    };
}

async function initDb() {
    await pool.query(`
        CREATE TABLE IF NOT EXISTS candidates (
            cid TEXT PRIMARY KEY,
            password TEXT NOT NULL,
            full_name TEXT NOT NULL,
            role TEXT NOT NULL,
            email TEXT DEFAULT '',
            phone TEXT DEFAULT '',
            city TEXT DEFAULT '',
            github TEXT DEFAULT '',
            linkedin TEXT DEFAULT '',
            portfolio TEXT DEFAULT '',
            bio TEXT DEFAULT '',
            skills JSONB DEFAULT '[]'::jsonb,
            readiness JSONB DEFAULT '{}'::jsonb,
            avatar_data_url TEXT DEFAULT '',
            calibrated_gpa NUMERIC(6,3) DEFAULT 0,
            grade TEXT DEFAULT '',
            practical_gpa NUMERIC(5,2) DEFAULT 0,
            top_priorities JSONB DEFAULT '[]'::jsonb,
            round2_focus JSONB DEFAULT '[]'::jsonb,
            parameters JSONB DEFAULT '[]'::jsonb,
            learning_modules JSONB DEFAULT '[]'::jsonb,
            env_checklist JSONB DEFAULT '{}'::jsonb,
            availability_pref JSONB DEFAULT '{}'::jsonb,
            availability_log JSONB DEFAULT '[]'::jsonb,
            completed_modules JSONB DEFAULT '[]'::jsonb,
            sim_baseline JSONB DEFAULT '{}'::jsonb,
            sim_state JSONB,
            chat_history JSONB DEFAULT '[]'::jsonb,
            round1_status TEXT DEFAULT 'Cleared',
            round2_status TEXT DEFAULT 'Yet to Schedule',
            round3_status TEXT DEFAULT 'Upcoming',
            offer_status TEXT DEFAULT 'Pending',
            admin_remarks TEXT DEFAULT '',
            round1_completed_at TIMESTAMPTZ DEFAULT '2026-12-02T18:00:00+05:30',
            round2_deadline_at TIMESTAMPTZ DEFAULT '2026-12-14T23:59:59+05:30',
            documents JSONB DEFAULT '{}'::jsonb,
            last_updated TIMESTAMPTZ DEFAULT NOW()
        );
    `);

    await pool.query(`ALTER TABLE candidates ADD COLUMN IF NOT EXISTS documents JSONB DEFAULT '{}'::jsonb;`);
    await pool.query(`ALTER TABLE candidates ADD COLUMN IF NOT EXISTS profile_status TEXT DEFAULT 'incomplete';`);
    await pool.query(`ALTER TABLE candidates ADD COLUMN IF NOT EXISTS product_manager TEXT DEFAULT '';`);

    // Clear old seeded random placeholder details if still present
    await pool.query(`
        UPDATE candidates
        SET email = '', phone = '', city = '', github = '', linkedin = '', portfolio = '', bio = '', skills = '[]'::jsonb
        WHERE email LIKE '%@example.com'
    `);

    await pool.query(`
        CREATE TABLE IF NOT EXISTS round2_slots (
            id SERIAL PRIMARY KEY,
            slot_date TEXT NOT NULL,
            slot_label TEXT NOT NULL,
            time_window TEXT NOT NULL,
            interviewer TEXT DEFAULT 'Vforever Tech Panel',
            meeting_link TEXT DEFAULT '',
            booked_by_cid TEXT REFERENCES candidates(cid) ON UPDATE CASCADE ON DELETE SET NULL,
            booked_at TIMESTAMPTZ,
            created_at TIMESTAMPTZ DEFAULT NOW()
        );
    `);

    await pool.query(`
        CREATE TABLE IF NOT EXISTS tickets (
            id SERIAL PRIMARY KEY,
            cid TEXT NOT NULL REFERENCES candidates(cid) ON UPDATE CASCADE ON DELETE CASCADE,
            type TEXT NOT NULL CHECK (type IN ('query', 'complaint')),
            subject TEXT NOT NULL,
            message TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved')),
            admin_reply TEXT DEFAULT '',
            replied_at TIMESTAMPTZ,
            created_at TIMESTAMPTZ DEFAULT NOW(),
            updated_at TIMESTAMPTZ DEFAULT NOW()
        );
    `);

    // Ensure ON UPDATE CASCADE on existing foreign keys so Admin CID changes cascade relationally
    await pool.query(`
        DO $$
        BEGIN
            IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'round2_slots_booked_by_cid_fkey') THEN
                ALTER TABLE round2_slots DROP CONSTRAINT round2_slots_booked_by_cid_fkey;
            END IF;
            ALTER TABLE round2_slots
                ADD CONSTRAINT round2_slots_booked_by_cid_fkey
                FOREIGN KEY (booked_by_cid) REFERENCES candidates(cid) ON UPDATE CASCADE ON DELETE SET NULL;

            IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tickets_cid_fkey') THEN
                ALTER TABLE tickets DROP CONSTRAINT tickets_cid_fkey;
            END IF;
            ALTER TABLE tickets
                ADD CONSTRAINT tickets_cid_fkey
                FOREIGN KEY (cid) REFERENCES candidates(cid) ON UPDATE CASCADE ON DELETE CASCADE;
        EXCEPTION WHEN OTHERS THEN NULL;
        END $$;
    `);

    await pool.query(`
        CREATE TABLE IF NOT EXISTS portal_settings (
            id INTEGER PRIMARY KEY DEFAULT 1,
            settings JSONB NOT NULL DEFAULT '{}'::jsonb,
            updated_at TIMESTAMPTZ DEFAULT NOW()
        );
    `);
    await pool.query(`
        INSERT INTO portal_settings (id, settings) VALUES (1, $1::jsonb) ON CONFLICT (id) DO NOTHING`,
        [JSON.stringify(DEFAULT_PORTAL_SETTINGS)]
    );

    await pool.query(`
        CREATE TABLE IF NOT EXISTS pm_alerts (
            id SERIAL PRIMARY KEY,
            target_cid TEXT REFERENCES candidates(cid) ON UPDATE CASCADE ON DELETE CASCADE,
            pm_name TEXT NOT NULL DEFAULT 'Product Manager',
            title TEXT NOT NULL,
            message TEXT NOT NULL,
            is_forced BOOLEAN NOT NULL DEFAULT true,
            created_at TIMESTAMPTZ DEFAULT NOW()
        );
    `);

    await pool.query(`
        CREATE TABLE IF NOT EXISTS pm_alert_responses (
            id SERIAL PRIMARY KEY,
            alert_id INTEGER NOT NULL REFERENCES pm_alerts(id) ON DELETE CASCADE,
            cid TEXT NOT NULL REFERENCES candidates(cid) ON UPDATE CASCADE ON DELETE CASCADE,
            answer TEXT NOT NULL,
            responded_at TIMESTAMPTZ DEFAULT NOW(),
            UNIQUE(alert_id, cid)
        );
    `);

    await pool.query(`
        CREATE TABLE IF NOT EXISTS interviews (
            id SERIAL PRIMARY KEY,
            cid TEXT NOT NULL UNIQUE REFERENCES candidates(cid) ON UPDATE CASCADE ON DELETE CASCADE,
            scheduled_date TEXT NOT NULL,
            scheduled_time TEXT NOT NULL,
            interviewer TEXT DEFAULT 'Vforever Tech Panel',
            meeting_link TEXT DEFAULT '',
            status TEXT NOT NULL DEFAULT 'under_review' CHECK (status IN ('under_review', 'confirmed', 'rescheduled', 'reschedule_requested', 'cancelled')),
            requested_by TEXT NOT NULL DEFAULT 'candidate' CHECK (requested_by IN ('candidate', 'admin')),
            admin_note TEXT DEFAULT '',
            updated_at TIMESTAMPTZ DEFAULT NOW()
        );
    `);

    await pool.query(`
        DO $$
        BEGIN
            IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'interviews_status_check') THEN
                ALTER TABLE interviews DROP CONSTRAINT interviews_status_check;
            END IF;
            ALTER TABLE interviews
                ADD CONSTRAINT interviews_status_check
                CHECK (status IN ('under_review', 'confirmed', 'rescheduled', 'reschedule_requested', 'cancelled'));
        EXCEPTION WHEN OTHERS THEN NULL;
        END $$;
    `);

    await pool.query(`
        CREATE TABLE IF NOT EXISTS ticket_messages (
            id SERIAL PRIMARY KEY,
            ticket_id INTEGER NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
            sender_role TEXT NOT NULL CHECK (sender_role IN ('admin', 'candidate')),
            sender_name TEXT DEFAULT '',
            message TEXT NOT NULL,
            created_at TIMESTAMPTZ DEFAULT NOW()
        );
    `);

    const candCount = await pool.query('SELECT COUNT(*)::int AS cnt FROM candidates');
    if (candCount.rows[0].cnt === 0) {
        for (const c of SEED_CANDIDATES) {
            await pool.query(
                `INSERT INTO candidates (
                    cid, password, full_name, role, email, phone, city, github, linkedin, portfolio, bio,
                    skills, readiness, avatar_data_url, calibrated_gpa, grade, practical_gpa,
                    top_priorities, round2_focus, parameters, learning_modules,
                    env_checklist, availability_pref, availability_log, completed_modules,
                    sim_baseline, sim_state, chat_history,
                    round1_status, round2_status, round3_status, offer_status,
                    round1_completed_at, round2_deadline_at
                ) VALUES (
                    $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,
                    $12,$13,$14,$15,$16,$17,
                    $18,$19,$20,$21,
                    $22,$23,$24,$25,
                    $26,$27,$28,
                    $29,$30,$31,$32,
                    $33,$34
                ) ON CONFLICT (cid) DO NOTHING`,
                [
                    c.cid, c.password, c.fullName, c.role, c.email, c.phone, c.city, c.github, c.linkedin, c.portfolio, c.bio,
                    JSON.stringify(c.skills), JSON.stringify(c.readiness), c.avatarDataUrl || '', c.calibratedGpa, c.grade, c.practicalGpa,
                    JSON.stringify(c.topPriorities), JSON.stringify(c.round2Focus), JSON.stringify(c.parameters), JSON.stringify(c.learningModules),
                    JSON.stringify(c.envChecklist), JSON.stringify(c.availabilityPref), JSON.stringify(c.availabilityLog), JSON.stringify(c.completedModules),
                    JSON.stringify(c.simBaseline), JSON.stringify(c.simState || c.simBaseline), JSON.stringify(c.chatHistory),
                    c.round1Status, c.round2Status, c.round3Status, c.offerStatus,
                    c.round1CompletedAt, c.round2DeadlineAt
                ]
            );
        }
        console.log('Seeded initial candidates into Neon DB.');
    }

    const slotCount = await pool.query('SELECT COUNT(*)::int AS cnt FROM round2_slots');
    if (slotCount.rows[0].cnt === 0) {
        for (const s of SEED_SLOTS) {
            await pool.query(
                `INSERT INTO round2_slots (slot_date, slot_label, time_window, interviewer) VALUES ($1, $2, $3, $4)`,
                [s.slotDate, s.slotLabel, s.timeWindow, s.interviewer]
            );
        }
        console.log('Seeded initial Round 2 slots into Neon DB.');
    }

    await initEmpDb(pool);
}

function requireAdmin(req, res, next) {
    const token = req.headers['x-admin-token'];
    if (token !== ADMIN_TOKEN) {
        return res.status(401).json({ error: 'Unauthorized access' });
    }
    next();
}

registerEmpRoutes(app, pool, requireAdmin, { ADMIN_ID, ADMIN_PASS, ADMIN_TOKEN });

app.get('/api/health', async (req, res) => {
    try {
        await pool.query('SELECT 1');
        res.json({ ok: true, db: 'neon-postgres' });
    } catch (err) {
        res.status(500).json({ ok: false, error: err.message });
    }
});

app.get('/api/portal-settings', async (req, res) => {
    try {
        const result = await pool.query('SELECT settings FROM portal_settings WHERE id = 1');
        const settings = Object.assign({}, DEFAULT_PORTAL_SETTINGS, result.rows[0] ? result.rows[0].settings : {});
        res.json({ settings });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/login', async (req, res) => {
    try {
        const cid = String(req.body.cid || '').trim();
        const password = String(req.body.password || '').trim();

        if (ADMIN_ID && ADMIN_PASS && cid.toLowerCase() === ADMIN_ID.toLowerCase() && password === ADMIN_PASS) {
            if (!ADMIN_TOKEN) {
                return res.status(500).json({ error: 'SERVER_CONFIG_ERROR', message: 'ADMIN_TOKEN is not configured on server.' });
            }
            return res.json({ role: 'admin', token: ADMIN_TOKEN });
        }

        const result = await pool.query('SELECT * FROM candidates WHERE cid = $1', [cid]);
        if (result.rows.length === 0) {
            return res.status(401).json({ error: 'CANDIDATE_NOT_FOUND', message: 'Invalid Candidate ID or Password.' });
        }
        const row = result.rows[0];
        if (row.password !== password) {
            return res.status(401).json({ error: 'INVALID_PASSWORD', message: 'The password entered is incorrect.' });
        }

        res.json({ role: 'candidate', candidate: mapCandidateRow(row) });
    } catch (err) {
        res.status(500).json({ error: 'SERVER_ERROR', message: err.message });
    }
});

app.get('/api/candidate/:cid', async (req, res) => {
    try {
        const { cid } = req.params;
        const result = await pool.query('SELECT * FROM candidates WHERE cid = $1', [cid]);
        if (result.rows.length === 0) return res.status(404).json({ error: 'Candidate not found' });
        res.json({ candidate: mapCandidateRow(result.rows[0]) });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/candidate/:cid', async (req, res) => {
    try {
        const { cid } = req.params;
        const b = req.body || {};
        const result = await pool.query(
            `UPDATE candidates SET
                full_name = COALESCE($2, full_name),
                email = COALESCE($3, email),
                phone = COALESCE($4, phone),
                city = COALESCE($5, city),
                github = COALESCE($6, github),
                linkedin = COALESCE($7, linkedin),
                portfolio = COALESCE($8, portfolio),
                bio = COALESCE($9, bio),
                skills = COALESCE($10::jsonb, skills),
                readiness = COALESCE($11::jsonb, readiness),
                avatar_data_url = COALESCE($12, avatar_data_url),
                env_checklist = COALESCE($13::jsonb, env_checklist),
                availability_pref = COALESCE($14::jsonb, availability_pref),
                availability_log = COALESCE($15::jsonb, availability_log),
                completed_modules = COALESCE($16::jsonb, completed_modules),
                sim_state = COALESCE($17::jsonb, sim_state),
                chat_history = COALESCE($18::jsonb, chat_history),
                documents = COALESCE($19::jsonb, documents),
                profile_status = CASE WHEN $20::boolean = true THEN 'under_review' ELSE profile_status END,
                last_updated = NOW()
            WHERE cid = $1
            RETURNING *`,
            [
                cid,
                b.fullName,
                b.email,
                b.phone,
                b.city,
                b.github,
                b.linkedin,
                b.portfolio,
                b.bio,
                b.skills ? JSON.stringify(b.skills) : null,
                b.readiness ? JSON.stringify(b.readiness) : null,
                b.avatarDataUrl,
                b.envChecklist ? JSON.stringify(b.envChecklist) : null,
                b.availabilityPref ? JSON.stringify(b.availabilityPref) : null,
                b.availabilityLog ? JSON.stringify(b.availabilityLog) : null,
                b.completedModules ? JSON.stringify(b.completedModules) : null,
                b.simState ? JSON.stringify(b.simState) : null,
                b.chatHistory ? JSON.stringify(b.chatHistory.slice(-30)) : null,
                b.documents ? JSON.stringify(b.documents) : null,
                Boolean(b.submitForReview)
            ]
        );
        if (result.rows.length === 0) return res.status(404).json({ error: 'Candidate not found' });
        res.json({ candidate: mapCandidateRow(result.rows[0]) });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/slots', async (req, res) => {
    try {
        const cid = String(req.query.cid || '').trim();
        const availRes = await pool.query(
            `SELECT * FROM round2_slots WHERE booked_by_cid IS NULL ORDER BY slot_date ASC, id ASC`
        );
        let myBookedSlot = null;
        if (cid) {
            const myRes = await pool.query(
                `SELECT * FROM round2_slots WHERE booked_by_cid = $1 LIMIT 1`,
                [cid]
            );
            if (myRes.rows.length > 0) myBookedSlot = mapSlotRow(myRes.rows[0]);
        }
        res.json({
            availableSlots: availRes.rows.map(mapSlotRow),
            myBookedSlot
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/slots/book', async (req, res) => {
    const client = await pool.connect();
    try {
        const cid = String(req.body.cid || '').trim();
        const slotId = Number(req.body.slotId);
        if (!cid || !slotId) {
            return res.status(400).json({ error: 'cid and slotId are required' });
        }

        await client.query('BEGIN');
        await client.query(
            `UPDATE round2_slots SET booked_by_cid = NULL, booked_at = NULL WHERE booked_by_cid = $1`,
            [cid]
        );

        const claimRes = await client.query(
            `UPDATE round2_slots
             SET booked_by_cid = $1, booked_at = NOW()
             WHERE id = $2 AND booked_by_cid IS NULL
             RETURNING *`,
            [cid, slotId]
        );

        if (claimRes.rows.length === 0) {
            await client.query('ROLLBACK');
            return res.status(409).json({ error: 'Slot is no longer available. Please pick another slot.' });
        }

        await client.query(
            `UPDATE candidates SET round2_status = 'Scheduled', last_updated = NOW() WHERE cid = $1`,
            [cid]
        );
        await client.query('COMMIT');

        const availRes = await pool.query(
            `SELECT * FROM round2_slots WHERE booked_by_cid IS NULL ORDER BY slot_date ASC, id ASC`
        );
        res.json({
            myBookedSlot: mapSlotRow(claimRes.rows[0]),
            availableSlots: availRes.rows.map(mapSlotRow),
            round2Status: 'Scheduled'
        });
    } catch (err) {
        await client.query('ROLLBACK');
        res.status(500).json({ error: err.message });
    } finally {
        client.release();
    }
});

app.post('/api/slots/cancel', async (req, res) => {
    const client = await pool.connect();
    try {
        const cid = String(req.body.cid || '').trim();
        if (!cid) return res.status(400).json({ error: 'cid is required' });

        await client.query('BEGIN');
        await client.query(
            `UPDATE round2_slots SET booked_by_cid = NULL, booked_at = NULL WHERE booked_by_cid = $1`,
            [cid]
        );
        await client.query(
            `UPDATE candidates SET round2_status = 'Yet to Schedule', last_updated = NOW() WHERE cid = $1`,
            [cid]
        );
        await client.query('COMMIT');

        const availRes = await pool.query(
            `SELECT * FROM round2_slots WHERE booked_by_cid IS NULL ORDER BY slot_date ASC, id ASC`
        );
        res.json({
            myBookedSlot: null,
            availableSlots: availRes.rows.map(mapSlotRow),
            round2Status: 'Yet to Schedule'
        });
    } catch (err) {
        await client.query('ROLLBACK');
        res.status(500).json({ error: err.message });
    } finally {
        client.release();
    }
});

async function attachTicketMessages(ticketRows) {
    if (!ticketRows.length) return [];
    const ids = ticketRows.map((t) => t.id);
    const msgsRes = await pool.query(
        `SELECT * FROM ticket_messages WHERE ticket_id = ANY($1::int[]) ORDER BY created_at ASC, id ASC`,
        [ids]
    );
    const byTicket = {};
    for (const m of msgsRes.rows) {
        if (!byTicket[m.ticket_id]) byTicket[m.ticket_id] = [];
        byTicket[m.ticket_id].push({
            id: m.id,
            ticketId: m.ticket_id,
            senderRole: m.sender_role,
            senderName: m.sender_name || (m.sender_role === 'admin' ? 'Hiring Team' : 'Candidate'),
            message: m.message,
            createdAt: m.created_at ? new Date(m.created_at).toISOString() : null
        });
    }
    return ticketRows.map((t) => mapTicketRow(t, byTicket[t.id] || []));
}

app.get('/api/interview/:cid', async (req, res) => {
    try {
        const { cid } = req.params;
        const result = await pool.query(`SELECT * FROM interviews WHERE cid = $1 LIMIT 1`, [cid]);
        res.json({ interview: result.rows[0] ? mapInterviewRow(result.rows[0]) : null });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/interview/request', async (req, res) => {
    const client = await pool.connect();
    try {
        const cid = String(req.body.cid || '').trim();
        const scheduledDate = String(req.body.scheduledDate || '').trim();
        const scheduledTime = String(req.body.scheduledTime || '').trim();
        if (!cid || !scheduledDate || !scheduledTime) {
            return res.status(400).json({ error: 'Candidate ID, date, and time are required.' });
        }
        await client.query('BEGIN');
        const cand = await client.query('SELECT cid FROM candidates WHERE cid = $1', [cid]);
        if (cand.rows.length === 0) {
            await client.query('ROLLBACK');
            return res.status(404).json({ error: 'Candidate not found' });
        }
        const result = await client.query(
            `INSERT INTO interviews (cid, scheduled_date, scheduled_time, status, requested_by, updated_at)
             VALUES ($1, $2, $3, 'under_review', 'candidate', NOW())
             ON CONFLICT (cid) DO UPDATE SET
                scheduled_date = EXCLUDED.scheduled_date,
                scheduled_time = EXCLUDED.scheduled_time,
                status = 'under_review',
                requested_by = 'candidate',
                updated_at = NOW()
             RETURNING *`,
            [cid, scheduledDate, scheduledTime]
        );
        await client.query(`UPDATE candidates SET round2_status = 'Under Review', last_updated = NOW() WHERE cid = $1`, [cid]);
        await client.query('COMMIT');
        res.json({ interview: mapInterviewRow(result.rows[0]), round2Status: 'Under Review' });
    } catch (err) {
        await client.query('ROLLBACK');
        res.status(500).json({ error: err.message });
    } finally {
        client.release();
    }
});

app.post('/api/interview/cancel', async (req, res) => {
    const client = await pool.connect();
    try {
        const cid = String(req.body.cid || '').trim();
        if (!cid) return res.status(400).json({ error: 'cid is required' });
        await client.query('BEGIN');
        await client.query(`DELETE FROM interviews WHERE cid = $1`, [cid]);
        await client.query(`UPDATE candidates SET round2_status = 'Yet to Schedule', last_updated = NOW() WHERE cid = $1`, [cid]);
        await client.query('COMMIT');
        res.json({ interview: null, round2Status: 'Yet to Schedule' });
    } catch (err) {
        await client.query('ROLLBACK');
        res.status(500).json({ error: err.message });
    } finally {
        client.release();
    }
});

app.get('/api/tickets', async (req, res) => {
    try {
        const cid = String(req.query.cid || '').trim();
        if (!cid) return res.status(400).json({ error: 'cid is required' });
        const result = await pool.query(
            `SELECT * FROM tickets WHERE cid = $1 ORDER BY created_at DESC`,
            [cid]
        );
        const tickets = await attachTicketMessages(result.rows);
        res.json({ tickets });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/tickets/:id/reply', async (req, res) => {
    try {
        const id = Number(req.params.id);
        const cid = String(req.body.cid || '').trim();
        const message = String(req.body.message || '').trim();
        if (!cid || !message) {
            return res.status(400).json({ error: 'Candidate ID and reply message are required.' });
        }
        const tRes = await pool.query(
            `SELECT t.*, c.full_name AS candidate_name FROM tickets t JOIN candidates c ON t.cid = c.cid WHERE t.id = $1 AND t.cid = $2`,
            [id, cid]
        );
        if (tRes.rows.length === 0) return res.status(404).json({ error: 'Ticket not found' });
        if (tRes.rows[0].status === 'resolved') {
            return res.status(400).json({ error: 'Ticket is resolved. Open a new ticket for further help.' });
        }
        await pool.query(
            `INSERT INTO ticket_messages (ticket_id, sender_role, sender_name, message) VALUES ($1, 'candidate', $2, $3)`,
            [id, tRes.rows[0].candidate_name || cid, message]
        );
        await pool.query(`UPDATE tickets SET updated_at = NOW() WHERE id = $1`, [id]);
        const [ticket] = await attachTicketMessages(tRes.rows);
        res.status(201).json({ ticket });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/tickets', async (req, res) => {
    try {
        const cid = String(req.body.cid || '').trim();
        const type = req.body.type === 'complaint' ? 'complaint' : 'query';
        const subject = String(req.body.subject || '').trim();
        const message = String(req.body.message || '').trim();

        if (!cid || !subject || !message) {
            return res.status(400).json({ error: 'Candidate ID, subject, and message are required.' });
        }

        const result = await pool.query(
            `INSERT INTO tickets (cid, type, subject, message) VALUES ($1, $2, $3, $4) RETURNING *`,
            [cid, type, subject, message]
        );
        res.status(201).json({ ticket: mapTicketRow(result.rows[0]) });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/admin/overview', requireAdmin, async (req, res) => {
    try {
        const candsRes = await pool.query(`SELECT * FROM candidates ORDER BY cid ASC`);
        const slotsRes = await pool.query(`
            SELECT s.*, c.full_name AS booked_by_name
            FROM round2_slots s
            LEFT JOIN candidates c ON s.booked_by_cid = c.cid
            ORDER BY s.slot_date ASC, s.id ASC
        `);
        const ticketsRes = await pool.query(`
            SELECT t.*, c.full_name AS candidate_name
            FROM tickets t
            JOIN candidates c ON t.cid = c.cid
            ORDER BY t.created_at DESC
        `);
        const settingsRes = await pool.query(`SELECT settings FROM portal_settings WHERE id = 1`);
        const portalSettings = Object.assign({}, DEFAULT_PORTAL_SETTINGS, settingsRes.rows[0] ? settingsRes.rows[0].settings : {});

        const alertsRes = await pool.query(`
            SELECT a.*, c.full_name AS target_name
            FROM pm_alerts a
            LEFT JOIN candidates c ON a.target_cid = c.cid
            ORDER BY a.created_at DESC
        `);
        const responsesRes = await pool.query(`
            SELECT r.*, c.full_name AS candidate_name
            FROM pm_alert_responses r
            JOIN candidates c ON r.cid = c.cid
            ORDER BY r.responded_at DESC
        `);
        const respByAlert = {};
        for (const r of responsesRes.rows) {
            if (!respByAlert[r.alert_id]) respByAlert[r.alert_id] = [];
            respByAlert[r.alert_id].push({
                id: r.id,
                cid: r.cid,
                candidateName: r.candidate_name,
                answer: r.answer,
                respondedAt: r.responded_at ? new Date(r.responded_at).toISOString() : null
            });
        }
        const pmAlerts = alertsRes.rows.map((a) => ({
            id: a.id,
            targetCid: a.target_cid || null,
            targetName: a.target_name || null,
            pmName: a.pm_name,
            title: a.title,
            message: a.message,
            isForced: Boolean(a.is_forced),
            createdAt: a.created_at ? new Date(a.created_at).toISOString() : null,
            responses: respByAlert[a.id] || []
        }));

        const interviewsRes = await pool.query(`
            SELECT i.*, c.full_name AS candidate_name
            FROM interviews i
            JOIN candidates c ON i.cid = c.cid
            ORDER BY i.scheduled_date ASC, i.updated_at DESC
        `);

        res.json({
            candidates: candsRes.rows.map((r) => mapCandidateRow(r, true)),
            slots: slotsRes.rows.map(mapSlotRow),
            interviews: interviewsRes.rows.map(mapInterviewRow),
            tickets: await attachTicketMessages(ticketsRes.rows),
            portalSettings,
            pmAlerts
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/admin/candidates', requireAdmin, async (req, res) => {
    try {
        const b = req.body || {};
        const cid = String(b.cid || '').trim();
        const password = String(b.password || '').trim();
        const fullName = String(b.fullName || '').trim();
        const role = String(b.role || 'Full-Stack Engineering Intern').trim();

        if (!cid || !password || !fullName) {
            return res.status(400).json({ error: 'CID, password, and fullName are required.' });
        }

        const existing = await pool.query('SELECT cid FROM candidates WHERE cid = $1', [cid]);
        if (existing.rows.length > 0) {
            return res.status(409).json({ error: 'Candidate ID already exists.' });
        }

        const template = SEED_CANDIDATES[0] || {};
        const calibratedGpa = b.calibratedGpa !== undefined && b.calibratedGpa !== '' ? Number(b.calibratedGpa) : 7.5;
        const practicalGpa = b.practicalGpa !== undefined && b.practicalGpa !== '' ? Number(b.practicalGpa) : 7.5;
        const grade = String(b.grade || 'B+').trim();

        const result = await pool.query(
            `INSERT INTO candidates (
                cid, password, full_name, role, email, phone, city, github, linkedin, portfolio, bio,
                skills, readiness, avatar_data_url, calibrated_gpa, grade, practical_gpa,
                top_priorities, round2_focus, parameters, learning_modules,
                env_checklist, availability_pref, availability_log, completed_modules,
                sim_baseline, sim_state, chat_history,
                round1_status, round2_status, round3_status, offer_status,
                admin_remarks, profile_status, product_manager,
                round1_completed_at, round2_deadline_at
            ) VALUES (
                $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,
                $12,$13,$14,$15,$16,$17,
                $18,$19,$20,$21,
                $22,$23,$24,$25,
                $26,$27,$28,
                $29,$30,$31,$32,
                $33,$34,$35,
                $36,$37
            ) RETURNING *`,
            [
                cid, password, fullName, role,
                b.email || '', b.phone || '', b.city || '', b.github || '', b.linkedin || '', b.portfolio || '', b.bio || '',
                JSON.stringify(Array.isArray(b.skills) ? b.skills : []),
                JSON.stringify(b.readiness || { ideReady: false, gitReady: false, micCamReady: false }),
                '', calibratedGpa, grade, practicalGpa,
                JSON.stringify(b.topPriorities || template.topPriorities || []),
                JSON.stringify(b.round2Focus || template.round2Focus || []),
                JSON.stringify(b.parameters || template.parameters || []),
                JSON.stringify(b.learningModules || template.learningModules || []),
                JSON.stringify({}), JSON.stringify({}), JSON.stringify([]), JSON.stringify([]),
                JSON.stringify(template.simBaseline || {}), JSON.stringify(template.simBaseline || {}), JSON.stringify([]),
                b.round1Status || 'Cleared',
                b.round2Status || 'Yet to Schedule',
                b.round3Status || 'Upcoming',
                b.offerStatus || 'Pending',
                b.adminRemarks || '',
                b.profileStatus || 'incomplete',
                b.productManager || '',
                new Date().toISOString(),
                b.round2DeadlineAt || '2026-12-14T23:59:59+05:30'
            ]
        );
        res.status(201).json({ candidate: mapCandidateRow(result.rows[0], true) });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

async function handleAdminUpdateCandidate(req, res) {
    const client = await pool.connect();
    try {
        const currentCid = req.params.cid;
        const b = req.body || {};
        const newCid = b.newCid !== undefined ? String(b.newCid).trim() : currentCid;
        if (!newCid) {
            return res.status(400).json({ error: 'Candidate ID cannot be empty.' });
        }

        await client.query('BEGIN');
        if (newCid !== currentCid) {
            const clash = await client.query('SELECT cid FROM candidates WHERE cid = $1', [newCid]);
            if (clash.rows.length > 0) {
                await client.query('ROLLBACK');
                return res.status(409).json({ error: 'Target Candidate ID already exists.' });
            }
        }

        const passwordVal = b.password !== undefined && String(b.password).trim() !== '' ? String(b.password).trim() : null;
        const result = await client.query(
            `UPDATE candidates SET
                cid = $2,
                password = COALESCE($3, password),
                full_name = COALESCE($4, full_name),
                role = COALESCE($5, role),
                calibrated_gpa = COALESCE($6, calibrated_gpa),
                grade = COALESCE($7, grade),
                practical_gpa = COALESCE($8, practical_gpa),
                email = COALESCE($9, email),
                phone = COALESCE($10, phone),
                city = COALESCE($11, city),
                github = COALESCE($12, github),
                linkedin = COALESCE($13, linkedin),
                portfolio = COALESCE($14, portfolio),
                bio = COALESCE($15, bio),
                skills = COALESCE($16::jsonb, skills),
                round1_status = COALESCE($17, round1_status),
                round2_status = COALESCE($18, round2_status),
                round3_status = COALESCE($19, round3_status),
                offer_status = COALESCE($20, offer_status),
                admin_remarks = COALESCE($21, admin_remarks),
                documents = COALESCE($22::jsonb, documents),
                profile_status = COALESCE($23, profile_status),
                product_manager = COALESCE($24, product_manager),
                round2_deadline_at = COALESCE($25::timestamptz, round2_deadline_at),
                last_updated = NOW()
            WHERE cid = $1
            RETURNING *`,
            [
                currentCid,
                newCid,
                passwordVal,
                b.fullName !== undefined ? b.fullName : null,
                b.role !== undefined ? b.role : null,
                b.calibratedGpa !== undefined && b.calibratedGpa !== '' ? Number(b.calibratedGpa) : null,
                b.grade !== undefined ? b.grade : null,
                b.practicalGpa !== undefined && b.practicalGpa !== '' ? Number(b.practicalGpa) : null,
                b.email !== undefined ? b.email : null,
                b.phone !== undefined ? b.phone : null,
                b.city !== undefined ? b.city : null,
                b.github !== undefined ? b.github : null,
                b.linkedin !== undefined ? b.linkedin : null,
                b.portfolio !== undefined ? b.portfolio : null,
                b.bio !== undefined ? b.bio : null,
                Array.isArray(b.skills) ? JSON.stringify(b.skills) : null,
                b.round1Status !== undefined ? b.round1Status : null,
                b.round2Status !== undefined ? b.round2Status : null,
                b.round3Status !== undefined ? b.round3Status : null,
                b.offerStatus !== undefined ? b.offerStatus : null,
                b.adminRemarks !== undefined ? b.adminRemarks : null,
                b.documents ? JSON.stringify(b.documents) : null,
                b.profileStatus !== undefined ? b.profileStatus : null,
                b.productManager !== undefined ? b.productManager : null,
                b.round2DeadlineAt ? b.round2DeadlineAt : null
            ]
        );
        if (result.rows.length === 0) {
            await client.query('ROLLBACK');
            return res.status(404).json({ error: 'Candidate not found' });
        }
        await client.query('COMMIT');
        res.json({ candidate: mapCandidateRow(result.rows[0], true) });
    } catch (err) {
        await client.query('ROLLBACK');
        res.status(500).json({ error: err.message });
    } finally {
        client.release();
    }
}

app.put('/api/admin/candidate/:cid/status', requireAdmin, handleAdminUpdateCandidate);
app.put('/api/admin/candidate/:cid', requireAdmin, handleAdminUpdateCandidate);

app.delete('/api/admin/candidate/:cid', requireAdmin, async (req, res) => {
    try {
        const { cid } = req.params;
        const result = await pool.query('DELETE FROM candidates WHERE cid = $1 RETURNING cid', [cid]);
        if (result.rows.length === 0) return res.status(404).json({ error: 'Candidate not found' });
        res.json({ deleted: true, cid });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/admin/slots', requireAdmin, async (req, res) => {
    try {
        const { slotDate, slotLabel, timeWindow, interviewer, meetingLink } = req.body || {};
        if (!slotDate || !slotLabel || !timeWindow) {
            return res.status(400).json({ error: 'slotDate, slotLabel, and timeWindow are required' });
        }
        const result = await pool.query(
            `INSERT INTO round2_slots (slot_date, slot_label, time_window, interviewer, meeting_link)
             VALUES ($1, $2, $3, $4, $5) RETURNING *`,
            [slotDate, slotLabel, timeWindow, interviewer || 'Vforever Tech Panel', meetingLink || '']
        );
        res.status(201).json({ slot: mapSlotRow(result.rows[0]) });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/admin/slots/:id', requireAdmin, async (req, res) => {
    const client = await pool.connect();
    try {
        const id = Number(req.params.id);
        const { slotDate, slotLabel, timeWindow, interviewer, meetingLink, bookedByCid } = req.body || {};
        await client.query('BEGIN');

        let nextBookedCid;
        if (bookedByCid !== undefined) {
            const cleaned = String(bookedByCid || '').trim();
            nextBookedCid = cleaned === '' ? null : cleaned;
            if (nextBookedCid) {
                const cand = await client.query('SELECT cid FROM candidates WHERE cid = $1', [nextBookedCid]);
                if (cand.rows.length === 0) {
                    await client.query('ROLLBACK');
                    return res.status(404).json({ error: 'Candidate CID not found for slot assignment.' });
                }
                // Release any other slot currently held by this candidate
                await client.query(`UPDATE round2_slots SET booked_by_cid = NULL, booked_at = NULL WHERE booked_by_cid = $1 AND id <> $2`, [nextBookedCid, id]);
            }
        }

        const result = await client.query(
            `UPDATE round2_slots SET
                slot_date = COALESCE($2, slot_date),
                slot_label = COALESCE($3, slot_label),
                time_window = COALESCE($4, time_window),
                interviewer = COALESCE($5, interviewer),
                meeting_link = COALESCE($6, meeting_link),
                booked_by_cid = CASE WHEN $7::boolean THEN $8 ELSE booked_by_cid END,
                booked_at = CASE WHEN $7::boolean THEN (CASE WHEN $8 IS NOT NULL THEN NOW() ELSE NULL END) ELSE booked_at END
            WHERE id = $1
            RETURNING *`,
            [
                id,
                slotDate !== undefined ? slotDate : null,
                slotLabel !== undefined ? slotLabel : null,
                timeWindow !== undefined ? timeWindow : null,
                interviewer !== undefined ? interviewer : null,
                meetingLink !== undefined ? meetingLink : null,
                bookedByCid !== undefined,
                nextBookedCid || null
            ]
        );
        if (result.rows.length === 0) {
            await client.query('ROLLBACK');
            return res.status(404).json({ error: 'Slot not found' });
        }

        if (bookedByCid !== undefined && nextBookedCid) {
            await client.query(`UPDATE candidates SET round2_status = 'Scheduled', last_updated = NOW() WHERE cid = $1`, [nextBookedCid]);
        }

        await client.query('COMMIT');
        res.json({ slot: mapSlotRow(result.rows[0]) });
    } catch (err) {
        await client.query('ROLLBACK');
        res.status(500).json({ error: err.message });
    } finally {
        client.release();
    }
});

app.delete('/api/admin/slots/:id', requireAdmin, async (req, res) => {
    try {
        const id = Number(req.params.id);
        await pool.query(`DELETE FROM round2_slots WHERE id = $1`, [id]);
        res.json({ deleted: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/admin/interview', requireAdmin, async (req, res) => {
    const client = await pool.connect();
    try {
        const b = req.body || {};
        const cid = String(b.cid || '').trim();
        const scheduledDate = String(b.scheduledDate || '').trim();
        const scheduledTime = String(b.scheduledTime || '').trim();
        const interviewer = String(b.interviewer || 'Vforever Tech Panel').trim();
        const meetingLink = String(b.meetingLink || '').trim();
        const status = ['under_review', 'confirmed', 'rescheduled', 'reschedule_requested', 'cancelled'].includes(b.status) ? b.status : 'confirmed';
        const adminNote = String(b.adminNote || '').trim();

        if (!cid || !scheduledDate || !scheduledTime) {
            return res.status(400).json({ error: 'Candidate ID, date, and time are required.' });
        }

        await client.query('BEGIN');
        const cand = await client.query('SELECT cid FROM candidates WHERE cid = $1', [cid]);
        if (cand.rows.length === 0) {
            await client.query('ROLLBACK');
            return res.status(404).json({ error: 'Candidate not found' });
        }

        const result = await client.query(
            `INSERT INTO interviews (cid, scheduled_date, scheduled_time, interviewer, meeting_link, status, requested_by, admin_note, updated_at)
             VALUES ($1, $2, $3, $4, $5, $6, 'admin', $7, NOW())
             ON CONFLICT (cid) DO UPDATE SET
                scheduled_date = EXCLUDED.scheduled_date,
                scheduled_time = EXCLUDED.scheduled_time,
                interviewer = EXCLUDED.interviewer,
                meeting_link = EXCLUDED.meeting_link,
                status = EXCLUDED.status,
                admin_note = EXCLUDED.admin_note,
                updated_at = NOW()
             RETURNING *`,
            [cid, scheduledDate, scheduledTime, interviewer, meetingLink, status, adminNote]
        );

        const nextRound2Status = status === 'confirmed' || status === 'rescheduled'
            ? 'Scheduled'
            : (status === 'under_review' ? 'Under Review' : 'Yet to Schedule');

        await client.query(
            `UPDATE candidates SET round2_status = $2, last_updated = NOW() WHERE cid = $1`,
            [cid, nextRound2Status]
        );
        await client.query('COMMIT');
        res.json({ interview: mapInterviewRow(result.rows[0]), round2Status: nextRound2Status });
    } catch (err) {
        await client.query('ROLLBACK');
        res.status(500).json({ error: err.message });
    } finally {
        client.release();
    }
});

app.delete('/api/admin/interview/:cid', requireAdmin, async (req, res) => {
    const client = await pool.connect();
    try {
        const { cid } = req.params;
        await client.query('BEGIN');
        await client.query('DELETE FROM interviews WHERE cid = $1', [cid]);
        await client.query(`UPDATE candidates SET round2_status = 'Yet to Schedule', last_updated = NOW() WHERE cid = $1`, [cid]);
        await client.query('COMMIT');
        res.json({ deleted: true });
    } catch (err) {
        await client.query('ROLLBACK');
        res.status(500).json({ error: err.message });
    } finally {
        client.release();
    }
});

app.put('/api/admin/tickets/:id', requireAdmin, async (req, res) => {
    try {
        const id = Number(req.params.id);
        const { status, adminReply } = req.body || {};
        const replyText = adminReply !== undefined ? String(adminReply).trim() : '';
        const result = await pool.query(
            `UPDATE tickets SET
                status = COALESCE($2, status),
                admin_reply = CASE WHEN $3 <> '' THEN $3 ELSE admin_reply END,
                replied_at = CASE WHEN $3 <> '' THEN NOW() ELSE replied_at END,
                updated_at = NOW()
            WHERE id = $1
            RETURNING *`,
            [id, status || null, replyText]
        );
        if (result.rows.length === 0) return res.status(404).json({ error: 'Ticket not found' });
        if (replyText) {
            await pool.query(
                `INSERT INTO ticket_messages (ticket_id, sender_role, sender_name, message) VALUES ($1, 'admin', 'Hiring Team', $2)`,
                [id, replyText]
            );
        }
        const [ticket] = await attachTicketMessages(result.rows);
        res.json({ ticket });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/admin/tickets/:id', requireAdmin, async (req, res) => {
    try {
        const id = Number(req.params.id);
        await pool.query(`DELETE FROM tickets WHERE id = $1`, [id]);
        res.json({ deleted: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/admin/portal-settings', requireAdmin, async (req, res) => {
    try {
        const b = req.body || {};
        const currentRes = await pool.query('SELECT settings FROM portal_settings WHERE id = 1');
        const current = Object.assign({}, DEFAULT_PORTAL_SETTINGS, currentRes.rows[0] ? currentRes.rows[0].settings : {});
        const updated = {
            brandName: b.brandName !== undefined ? String(b.brandName) : current.brandName,
            portalTitle: b.portalTitle !== undefined ? String(b.portalTitle) : current.portalTitle,
            loginTitle: b.loginTitle !== undefined ? String(b.loginTitle) : current.loginTitle,
            loginSubtitle: b.loginSubtitle !== undefined ? String(b.loginSubtitle) : current.loginSubtitle,
            announcementBanner: b.announcementBanner !== undefined ? String(b.announcementBanner) : current.announcementBanner,
            round2Instructions: b.round2Instructions !== undefined ? String(b.round2Instructions) : current.round2Instructions,
            supportNote: b.supportNote !== undefined ? String(b.supportNote) : current.supportNote,
            footerNote: b.footerNote !== undefined ? String(b.footerNote) : current.footerNote
        };
        await pool.query(
            `INSERT INTO portal_settings (id, settings, updated_at) VALUES (1, $1::jsonb, NOW())
             ON CONFLICT (id) DO UPDATE SET settings = EXCLUDED.settings, updated_at = NOW()`,
            [JSON.stringify(updated)]
        );
        res.json({ settings: updated });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.get('/api/candidate/:cid/alerts', async (req, res) => {
    try {
        const { cid } = req.params;
        const candRes = await pool.query('SELECT cid, product_manager FROM candidates WHERE cid = $1', [cid]);
        if (candRes.rows.length === 0) return res.status(404).json({ error: 'Candidate not found' });
        const assignedPm = candRes.rows[0].product_manager || '';

        const pendingRes = await pool.query(
            `SELECT a.*
             FROM pm_alerts a
             LEFT JOIN pm_alert_responses r ON r.alert_id = a.id AND r.cid = $1
             WHERE (a.target_cid IS NULL OR a.target_cid = $1)
               AND r.id IS NULL
             ORDER BY a.created_at ASC`,
            [cid]
        );
        const alerts = pendingRes.rows.map((a) => ({
            id: a.id,
            targetCid: a.target_cid || null,
            pmName: a.pm_name && a.pm_name !== 'Product Manager' ? a.pm_name : (assignedPm || 'Product Manager'),
            title: a.title,
            message: a.message,
            isForced: Boolean(a.is_forced),
            createdAt: a.created_at ? new Date(a.created_at).toISOString() : null
        }));
        res.json({ alerts });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/alerts/:id/respond', async (req, res) => {
    try {
        const alertId = Number(req.params.id);
        const cid = String(req.body.cid || '').trim();
        const answer = String(req.body.answer || '').trim();
        if (!cid || !answer) {
            return res.status(400).json({ error: 'Candidate ID and answer are required.' });
        }
        await pool.query(
            `INSERT INTO pm_alert_responses (alert_id, cid, answer, responded_at)
             VALUES ($1, $2, $3, NOW())
             ON CONFLICT (alert_id, cid) DO UPDATE SET answer = EXCLUDED.answer, responded_at = NOW()`,
            [alertId, cid, answer]
        );
        res.json({ ok: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/admin/alerts', requireAdmin, async (req, res) => {
    try {
        const b = req.body || {};
        const targetCid = b.targetCid && String(b.targetCid).trim() ? String(b.targetCid).trim() : null;
        const pmName = String(b.pmName || '').trim() || 'Product Manager';
        const title = String(b.title || '').trim();
        const message = String(b.message || '').trim();
        if (!title || !message) {
            return res.status(400).json({ error: 'Alert title and message are required.' });
        }
        if (targetCid) {
            const exists = await pool.query('SELECT cid FROM candidates WHERE cid = $1', [targetCid]);
            if (exists.rows.length === 0) {
                return res.status(404).json({ error: 'Target Candidate ID not found.' });
            }
        }
        const result = await pool.query(
            `INSERT INTO pm_alerts (target_cid, pm_name, title, message, is_forced)
             VALUES ($1, $2, $3, $4, true) RETURNING *`,
            [targetCid, pmName, title, message]
        );
        res.status(201).json({ alert: result.rows[0] });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/admin/alerts/:id', requireAdmin, async (req, res) => {
    try {
        const id = Number(req.params.id);
        await pool.query('DELETE FROM pm_alerts WHERE id = $1', [id]);
        res.json({ deleted: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

let initPromise = null;
function ensureDbReady() {
    if (!initPromise) {
        initPromise = initDb();
    }
    return initPromise;
}

if (require.main === module) {
    ensureDbReady()
        .then(() => {
            app.listen(PORT, () => {
                console.log(`Vforever Portal server running on http://localhost:${PORT}/hiring`);
            });
        })
        .catch((err) => {
            console.error('Failed to initialize Neon DB:', err);
            process.exit(1);
        });
}

module.exports = { app, ensureDbReady };
