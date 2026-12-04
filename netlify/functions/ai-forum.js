const { schedule } = require('@netlify/functions');
const { adminClient } = require('./_shared');
const { runPlanner } = require('./_aiforum');

// Plánovač AI fóra: spouští se každé 4 hodiny (cron v UTC), většina běhů neudělá nic a nevolá AI.
// Pravidla (okno 8–22 h, nejvýše 2 příspěvky denně, odstupy, fronta témat): docs/navrh-ai-forum.md.
// Vypnutí: proměnná prostředí AI_FORUM_OFF=1.
const handler = async () => {
  try {
    const result = await runPlanner(adminClient());
    console.log('[ai-forum]', JSON.stringify(result));
    return { statusCode: 200 };
  } catch (e) {
    console.error('[ai-forum] chyba:', e.message);
    return { statusCode: 500 };
  }
};

exports.handler = schedule('0 */4 * * *', handler);
