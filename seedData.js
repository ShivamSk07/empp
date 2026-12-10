const SEED_CANDIDATES = [
    {
        cid: '101011',
        password: 'dishashivam',
        fullName: 'Disha Soni',
        role: 'Web Developer Intern',
        calibratedGpa: 6.042,
        grade: 'B−',
        practicalGpa: 7.80,
        email: '',
        phone: '',
        city: '',
        github: '',
        linkedin: '',
        portfolio: '',
        bio: '',
        skills: [],
        readiness: {
            sixDayWeek: true,
            noHolidayPolicy: true,
            laptopWifi: true,
            remoteDeadlines: true
        },
        avatarDataUrl: '',
        profileStatus: 'incomplete',
        productManager: '',
        envChecklist: {
            ideReady: false,
            nodeGitReady: false,
            wifiScreenShare: false,
            devToolsReady: false,
            mernBoilerplate: false
        },
        availabilityPref: {
            preferredDays: 'Weekdays (Mon – Fri)',
            timeWindow: 'Afternoon (2:00 PM – 6:00 PM IST)',
            stackNotes: 'VS Code · HTML/CSS/JS + React'
        },
        availabilityLog: [],
        completedModules: [],
        simBaseline: {
            round2Coding: 7,
            coreJsReact: 4,
            backendReasoning: 5,
            onboardingReady: true
        },
        simState: null,
        chatHistory: [],
        topPriorities: [
            {
                title: 'React State & Event Loop Precision',
                detail: 'Master React controlled components, one-way data flow, and JavaScript Event Loop priority (Sync → Microtasks → Macrotasks) ahead of live Round 2 coding.'
            },
            {
                title: 'Responsive CSS & Express Middleware',
                detail: 'Practice fluid responsive Flexbox/Grid layouts and Express (req, res, next) middleware chains to ship styled, interactive features quickly.'
            }
        ],
        round2Focus: [
            'Build on your accurate semantic HTML structure and layout planning by adding responsive CSS (Flexbox/Grid) early in the live session.',
            'Practice React controlled inputs (useState + onChange) and unidirectional props flow for interactive product features.',
            'Review JavaScript Event Loop execution order (Call Stack → Microtasks → Macrotasks) so async API calls stay bug-free during live debugging.',
            'Be prepared to structure a clean Express.js middleware chain (req, res, next) and explain SQL vs. NoSQL choices for JD product modules.'
        ],
        parameters: [
            {
                id: 'p1',
                title: 'Practical Task Execution & Approach',
                weight: 45,
                score: 7.80,
                wentWell: 'Accurate semantic HTML structure and clean layout planning for the header, navigation, and logo.',
                gaps: 'CSS styling remained incomplete within the timed window.',
                benchmark: 'In live production coding, scaffold semantic HTML in 8–10 minutes and immediately layer responsive Flexbox/Grid CSS and interactivity.'
            },
            {
                id: 'p2',
                title: 'Web & Networking Fundamentals',
                weight: 12,
                score: 5.40,
                wentWell: 'Clear grasp of HTTPS encryption intent and browser caching for faster repeat visits.',
                gaps: 'Needs precision on TCP/TLS handshake mechanics and the full DNS-to-render pipeline.',
                benchmark: 'Trace DNS → TCP 3-way handshake → TLS → HTTP request → DOM/CSSOM/Render Tree cleanly, separating transport encryption from hashing/tokens.'
            },
            {
                id: 'p3',
                title: 'JavaScript Core & Browser Runtime',
                weight: 13,
                score: 4.90,
                wentWell: 'Accurate explanations of debouncing user input, garbage collection, and event bubbling/capturing hierarchies.',
                gaps: 'Event loop priority order (synchronous → microtasks → macrotasks) and hoisting need correction.',
                benchmark: 'Drain synchronous Call Stack frames first, then all Microtasks (Promise.then), and only then pick the next Macrotask (setTimeout).'
            },
            {
                id: 'p4',
                title: 'Modern Frontend & React Architecture',
                weight: 10,
                score: 3.60,
                wentWell: 'Strong foundational HTML/CSS command and honest self-awareness of current stack strengths.',
                gaps: 'Needs React one-way data flow, controlled components, responsive vs. adaptive layout design, hydration, and SSG vs. ISR.',
                benchmark: 'Use fluid grids and CSS media queries for viewport responsiveness, manage React form state via controlled inputs, and know SSG vs. ISR.'
            },
            {
                id: 'p5',
                title: 'Backend, Security & Databases',
                weight: 10,
                score: 5.20,
                wentWell: 'Clear distinction between authentication vs. authorization and practical understanding of rate limiting.',
                gaps: 'Deepen Express middleware pipeline mechanics and SQL vs. NoSQL trade-offs (ACID transactions, scaling, joins).',
                benchmark: 'Chain Express (req, res, next) middleware for logging/auth/parsing, and weigh ACID relational joins vs. flexible NoSQL horizontal scaling.'
            },
            {
                id: 'p6',
                title: 'AI Tools & Modern Workflows',
                weight: 10,
                score: 6.40,
                wentWell: 'Solid awareness of Model Context Protocol (MCP) and IDE integrations (VS Code, Copilot, Canva plugins).',
                gaps: 'Refine structured function-calling schema knowledge and manual code auditing.',
                benchmark: 'Combine AI workflow awareness with self-authored, clean, debuggable code during 1-on-1 live engineering sessions.'
            }
        ],
        learningModules: [
            {
                id: 'd-m1',
                title: 'JavaScript Event Loop & Hoisting',
                priority: 'High Impact',
                time: '15 min drill',
                cheatsheet: 'Order: (1) Synchronous Call Stack → (2) All Microtasks (Promise.then, queueMicrotask) → (3) One Macrotask (setTimeout, I/O). Function declarations hoist; let/const sit in the Temporal Dead Zone.',
                drill: 'Write a 6-line script mixing console.log, setTimeout(..., 0), and Promise.resolve().then(...) and predict the exact console order before running it.'
            },
            {
                id: 'd-m2',
                title: 'React Controlled Components & One-Way Flow',
                priority: 'High Impact',
                time: '15 min drill',
                cheatsheet: 'Data flows top-down from parent to child via props. Controlled inputs bind value={state} and update via onChange={(e) => setState(e.target.value)}.',
                drill: 'Build a live search & filter input in React that filters a list of 6 items dynamically without mutating the source array.'
            },
            {
                id: 'd-m3',
                title: 'Responsive vs. Adaptive CSS Layouts',
                priority: 'High Impact',
                time: '15 min drill',
                cheatsheet: 'Responsive design adapts fluidly across screen widths using %, fr, Flexbox/Grid, and @media queries—distinct from :hover states.',
                drill: 'Code a 3-column desktop card grid with a navbar that collapses cleanly to 1 column under 640px with zero horizontal overflow.'
            },
            {
                id: 'd-m4',
                title: 'Express.js Middleware Pipeline',
                priority: 'MERN Track',
                time: '15 min drill',
                cheatsheet: 'Middleware (req, res, next) runs sequentially on incoming requests for JSON parsing, logging, and auth—always call next() to pass control.',
                drill: 'Write a 20-line Express server with a request logger middleware, an API key check middleware, and a GET /api/products route.'
            },
            {
                id: 'd-m5',
                title: 'SQL vs. NoSQL Trade-offs & Scaling',
                priority: 'Core Gap',
                time: '15 min drill',
                cheatsheet: 'SQL enforces strict schemas, joins, and ACID transactions (ideal for ERP/billing). NoSQL offers flexible schemas and horizontal scale-out.',
                drill: 'Compare a 2-table SQL schema vs. a 1-collection MongoDB document for an order module and note 2 trade-offs of each.'
            },
            {
                id: 'd-m6',
                title: 'TCP/TLS, Hydration & SSG vs. ISR',
                priority: 'Core Gap',
                time: '15 min drill',
                cheatsheet: 'TCP ensures ordered delivery; TLS encrypts HTTP traffic in transit. Hydration attaches JS listeners to server HTML; SSG builds once, ISR revalidates.',
                drill: 'Practice a 60-second verbal explanation of how HTTPS secures a login request from browser to Express server.'
            }
        ],
        round1Status: 'Cleared',
        round2Status: 'Yet to Schedule',
        round3Status: 'Upcoming',
        offerStatus: 'Pending',
        round1CompletedAt: '2026-12-02T18:00:00+05:30',
        round2DeadlineAt: '2026-12-14T23:59:59+05:30'
    },
    {
        cid: '101015',
        password: 'shrutirohit',
        fullName: 'Shruti Mehra',
        role: 'Web Developer Intern',
        calibratedGpa: 7.083,
        grade: 'B+',
        practicalGpa: 5.42,
        email: '',
        phone: '',
        city: '',
        github: '',
        linkedin: '',
        portfolio: '',
        bio: '',
        skills: [],
        readiness: {
            sixDayWeek: true,
            noHolidayPolicy: true,
            laptopWifi: true,
            remoteDeadlines: true
        },
        avatarDataUrl: '',
        profileStatus: 'incomplete',
        productManager: '',
        envChecklist: {
            ideReady: false,
            nodeGitReady: false,
            wifiScreenShare: false,
            devToolsReady: false,
            mernBoilerplate: false
        },
        availabilityPref: {
            preferredDays: 'Weekdays (Mon – Fri)',
            timeWindow: 'Afternoon (2:00 PM – 6:00 PM IST)',
            stackNotes: 'VS Code · React + Node/MERN'
        },
        availabilityLog: [],
        completedModules: [],
        simBaseline: {
            round2Coding: 6,
            coreJsReact: 8,
            backendReasoning: 8,
            onboardingReady: true
        },
        simState: null,
        chatHistory: [],
        topPriorities: [
            {
                title: 'Layout-First Live Coding Architecture',
                detail: 'Map semantic HTML containers and responsive CSS regions before writing tags so live Round 2 builds align cleanly with target component architecture.'
            },
            {
                title: 'Tree Shaking, Prop Drilling & MERN Bridge',
                detail: 'Close remaining React/bundler vocabulary gaps and translate your strong Java/JDBC backend instincts smoothly into Express & MongoDB.'
            }
        ],
        round2Focus: [
            'Complement your strong JavaScript and browser-internals mastery by spending the first 3 minutes sketching component boundaries and layout containers before coding.',
            'Structure semantic HTML and responsive CSS (Flexbox/Grid or Tailwind) systematically rather than rushing raw unstyled markup.',
            'Avoid over-nesting DOM trees or prop drilling—use clean component composition or React Context API when sharing state.',
            'Narrate your architectural decisions and trade-offs step-by-step while screen-sharing with the interviewer.'
        ],
        parameters: [
            {
                id: 'p1',
                title: 'Practical Task Execution & Approach',
                weight: 45,
                score: 5.42,
                wentWell: 'Baseline 5.50 / Calibrated 5.42 — Completed an initial HTML pass within the 30–35 minute timed window and demonstrated strong underlying ReactJS/Tailwind capability in portfolio work.',
                gaps: 'CSS styling remained pending at the checkpoint, and top-down HTML container structure needs cleaner semantic hierarchy before styling.',
                benchmark: 'Map semantic containers (<header>, <main>, <section>, grid wrappers) in the first 12 minutes, then style incrementally with responsive Flexbox/Grid or Tailwind.'
            },
            {
                id: 'p2',
                title: 'Core Web & Browser Rendering Internals',
                weight: 10,
                score: 9.12,
                wentWell: 'Strong explanation of DOM vs. Render Tree, reflow vs. repaint, critical rendering path (parsing to compositing), and cookies/localStorage/sessionStorage lifecycles.',
                gaps: 'Apply this deep rendering knowledge directly to shallow, clean DOM trees during live UI builds.',
                benchmark: 'Maintain this high standard while wiring authenticated cross-origin API calls and minimizing layout thrashing in live code.'
            },
            {
                id: 'p3',
                title: 'JavaScript Runtime & Async Mechanics',
                weight: 15,
                score: 8.90,
                wentWell: 'Accurate explanations of single-threaded event loop, lexical scope, closures, pass-by-value vs. reference, and immutability.',
                gaps: 'Pair this runtime fluency with calm verbal narration during live debugging.',
                benchmark: 'Leverage your runtime mastery to write immutable React state updates and clean async/await error boundaries.'
            },
            {
                id: 'p4',
                title: 'Frontend Frameworks & UI Architecture',
                weight: 10,
                score: 6.82,
                wentWell: 'Understands React immutability benefits for efficient rerendering, component reusability, and Tailwind CSS UI building.',
                gaps: 'Gaps in ES module bundler tree shaking and React prop drilling patterns.',
                benchmark: 'Use named ES exports for dead-code tree shaking and solve multi-level prop drilling with React Context or component composition.'
            },
            {
                id: 'p5',
                title: 'Backend Systems, Databases & APIs',
                weight: 10,
                score: 8.35,
                wentWell: 'Strong Java/JDBC/Oracle project experience and accurate database connection pooling mechanics.',
                gaps: "Map your relational Java/JDBC experience smoothly into Node.js, Express, and MongoDB for the JD's MERN preference.",
                benchmark: 'Structure clean Express routers, async controllers, and connection-pooled database layers cleanly.'
            },
            {
                id: 'p6',
                title: 'Web Security, AI Tooling & Portfolio',
                weight: 10,
                score: 8.80,
                wentWell: 'Accurate SOP, CORS, and OAuth explanations; sharp prompt injection vs. SQL injection analogy; Google Stitch awareness; strong full-stack portfolio (Placement Portal & Saki).',
                gaps: 'Ensure your own live-coded UI components reflect the same modular reusability discipline you articulated.',
                benchmark: 'Extract reusable UI sub-components (cards, buttons, inputs) during your live Round 2 product build.'
            }
        ],
        learningModules: [
            {
                id: 's-m1',
                title: 'Layout-First Semantic UI Architecture',
                priority: 'High Impact',
                time: '15 min drill',
                cheatsheet: 'Before coding, box out <header>, <nav>, <main>, <section>, and <footer>. Keep DOM depth shallow and assign Flexbox/Grid containers cleanly.',
                drill: 'Take a dashboard card layout, sketch its container tree in 3 minutes, and code clean HTML + Tailwind/CSS in 12 minutes.'
            },
            {
                id: 's-m2',
                title: 'Responsive CSS & Modular Component Styling',
                priority: 'High Impact',
                time: '15 min drill',
                cheatsheet: 'Style mobile-first (375px), scale cleanly at md/lg breakpoints, and avoid brittle fixed pixel widths so layouts never overflow.',
                drill: 'Build a reusable responsive product card grid with a sticky filter bar and test at 375px and 1280px.'
            },
            {
                id: 's-m3',
                title: 'Solving Prop Drilling (Context & Composition)',
                priority: 'Core Gap',
                time: '15 min drill',
                cheatsheet: 'Prop drilling passes data through intermediate components that do not use it. Solve it with children composition or React Context API.',
                drill: 'Refactor a 3-level nested React component tree to consume shared user state via createContext and useContext.'
            },
            {
                id: 's-m4',
                title: 'ES Module Tree Shaking & Clean Imports',
                priority: 'Core Gap',
                time: '15 min drill',
                cheatsheet: 'Bundlers (Vite/Webpack) statically analyze ES6 import/export statements to remove unused dead code from production bundles.',
                drill: 'Create a utility module with 3 named exports, import only 1 in a component, and verify how named exports support tree shaking.'
            },
            {
                id: 's-m5',
                title: 'Bridging Java/JDBC to Express & MongoDB',
                priority: 'MERN Track',
                time: '15 min drill',
                cheatsheet: 'Map Servlet → Express Router; JDBC Pool → MongoDB Driver Pool; Oracle Tables → Mongoose Schemas with async/await handlers.',
                drill: 'Write a clean Express router with GET/POST endpoints, JSON middleware, and structured error handling.'
            },
            {
                id: 's-m6',
                title: 'Live Coding Narration & Debugging Workflow',
                priority: 'High Impact',
                time: '15 min drill',
                cheatsheet: 'In 1-on-1 paired sessions: (1) Clarify requirements, (2) Outline component/API plan, (3) Build MVP first, (4) Test edge cases aloud.',
                drill: 'Practice a 15-minute timed React feature build while explaining every state update and CSS decision out loud.'
            }
        ],
        round1Status: 'Cleared',
        round2Status: 'Yet to Schedule',
        round3Status: 'Upcoming',
        offerStatus: 'Pending',
        round1CompletedAt: '2026-12-02T18:00:00+05:30',
        round2DeadlineAt: '2026-12-14T23:59:59+05:30'
    }
];

const SEED_SLOTS = [
    { slotDate: '2026-12-11', slotLabel: 'Fri, 11 Dec 2026', timeWindow: '11:00 AM – 12:00 PM IST', interviewer: 'Vforever Tech Panel' },
    { slotDate: '2026-12-11', slotLabel: 'Fri, 11 Dec 2026', timeWindow: '03:00 PM – 04:00 PM IST', interviewer: 'Vforever Tech Panel' },
    { slotDate: '2026-12-12', slotLabel: 'Sat, 12 Dec 2026', timeWindow: '11:30 AM – 12:30 PM IST', interviewer: 'Vforever Tech Panel' },
    { slotDate: '2026-12-12', slotLabel: 'Sat, 12 Dec 2026', timeWindow: '04:00 PM – 05:00 PM IST', interviewer: 'Vforever Tech Panel' },
    { slotDate: '2026-12-13', slotLabel: 'Sun, 13 Dec 2026', timeWindow: '12:00 PM – 01:00 PM IST', interviewer: 'Vforever Tech Panel' },
    { slotDate: '2026-12-14', slotLabel: 'Mon, 14 Dec 2026', timeWindow: '10:30 AM – 11:30 AM IST', interviewer: 'Vforever Tech Panel' },
    { slotDate: '2026-12-14', slotLabel: 'Mon, 14 Dec 2026', timeWindow: '03:30 PM – 04:30 PM IST', interviewer: 'Vforever Tech Panel' },
    { slotDate: '2026-12-14', slotLabel: 'Mon, 14 Dec 2026', timeWindow: '06:30 PM – 07:30 PM IST', interviewer: 'Vforever Tech Panel' }
];

module.exports = { SEED_CANDIDATES, SEED_SLOTS };

