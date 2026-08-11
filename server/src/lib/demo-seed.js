import bcrypt from 'bcryptjs';

/**
 * The workforce a fresh RoleGate starts with: the three reviewer accounts named
 * in the submission, plus enough filler to make pagination, search and sorting
 * do real work in the admin table.
 *
 * One definition, two callers — `prisma/seed.js` runs it against PostgreSQL, and
 * the memory driver runs it at boot for the zero-setup demo and the test suite.
 */
export const demoCredentials = () => ({
  admin: {
    email: process.env.SEED_ADMIN_EMAIL ?? 'admin@rolegate.dev',
    password: process.env.SEED_ADMIN_PASSWORD ?? 'AdminPass123!',
  },
  editor: {
    email: process.env.SEED_EDITOR_EMAIL ?? 'editor@rolegate.dev',
    password: process.env.SEED_EDITOR_PASSWORD ?? 'EditorPass123!',
  },
  viewer: {
    email: process.env.SEED_VIEWER_EMAIL ?? 'viewer@rolegate.dev',
    password: process.env.SEED_VIEWER_PASSWORD ?? 'ViewerPass123!',
  },
});

const WORKFORCE = [
  ['Amara Okonjo', 'EDITOR', 'ACTIVE'],
  ['Petra Lindqvist', 'EDITOR', 'ACTIVE'],
  ['Dev Raghunathan', 'VIEWER', 'ACTIVE'],
  ['Sofia Marchetti', 'VIEWER', 'INACTIVE'],
  ['Yusuf Demir', 'VIEWER', 'ACTIVE'],
  ['Clara Nwosu', 'ADMIN', 'ACTIVE'],
  ['Tobias Wren', 'VIEWER', 'ACTIVE'],
  ['Hana Sato', 'EDITOR', 'INACTIVE'],
  ['Miguel Arriaga', 'VIEWER', 'ACTIVE'],
  ['Elif Kaya', 'VIEWER', 'ACTIVE'],
  ['Noor Rahman', 'EDITOR', 'ACTIVE'],
  ['Jonas Berg', 'VIEWER', 'INACTIVE'],
];

export const FILLER_PASSWORD = 'DemoPass123!';

/**
 * Hashing 15 accounts at cost 12 takes a couple of seconds, which is right for a
 * one-off seed and wrong for a test suite that reseeds per file. Tests pass a
 * lower cost; nothing that touches production data ever does.
 */
export async function seedDemoData(client, { rounds = 12, quiet = false } = {}) {
  const cfg = demoCredentials();
  const hashes = new Map();
  const hash = async (plain) => {
    if (!hashes.has(plain)) hashes.set(plain, await bcrypt.hash(plain, rounds));
    return hashes.get(plain);
  };

  const upsert = async (name, email, password, role, status) =>
    client.user.upsert({
      where: { email },
      update: { name, role, status, passwordHash: await hash(password) },
      create: { name, email, passwordHash: await hash(password), role, status },
      select: { id: true, email: true, role: true },
    });

  const admin = await upsert('Ada Okafor', cfg.admin.email, cfg.admin.password, 'ADMIN', 'ACTIVE');
  const editor = await upsert('Rafi Mensah', cfg.editor.email, cfg.editor.password, 'EDITOR', 'ACTIVE');
  const viewer = await upsert('Lena Vasquez', cfg.viewer.email, cfg.viewer.password, 'VIEWER', 'ACTIVE');

  for (const [name, role, status] of WORKFORCE) {
    const email = `${name.toLowerCase().replace(/[^a-z]+/g, '.')}@rolegate.dev`;
    await upsert(name, email, FILLER_PASSWORD, role, status);
  }

  if ((await client.document.count()) === 0) {
    await client.document.createMany({
      data: [
        {
          title: 'Q3 onboarding checklist',
          body: 'Steps for bringing a new hire onto the platform.',
          ownerId: editor.id,
        },
        {
          title: 'Incident review — cookie flags',
          body: 'What we changed after the sameSite audit.',
          ownerId: editor.id,
        },
        {
          title: 'My saved filters',
          body: 'Personal notes. Only the owner and an admin should reach this.',
          ownerId: viewer.id,
        },
        {
          title: 'Access review calendar',
          body: 'Quarterly review of who holds which role.',
          ownerId: admin.id,
        },
      ],
    });
  }

  if (!quiet) {
    const total = await client.user.count();
    console.log(`Seeded ${total} users.`);
    console.table([
      { role: 'Admin', email: cfg.admin.email, password: cfg.admin.password },
      { role: 'Editor', email: cfg.editor.email, password: cfg.editor.password },
      { role: 'Viewer', email: cfg.viewer.email, password: cfg.viewer.password },
    ]);
  }

  return { admin, editor, viewer, credentials: cfg };
}
