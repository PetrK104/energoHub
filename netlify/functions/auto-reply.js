const { schedule } = require('@netlify/functions');
const { adminClient, botReply, BOT_REPLY_LIMIT, BOT_MIN_GAP_HOURS } = require('./_shared');

const STALE_REPLY_DAYS = 2;          // vlákno s odpověďmi je „staré“ po 2 dnech bez aktivity (dřív 3 dny)
const MIN_GAP_HOURS = BOT_MIN_GAP_HOURS;   // nejmenší odstup od posledního příspěvku bota ve vlákně (stejné pravidlo jako v botReply)
const MAX_THREADS_PER_RUN = 3;

const handler = async () => {
  const supabase = adminClient();

  const { data: threads, error: threadsErr } = await supabase
    .from('threads').select('*').eq('bot_mode', 'active').is('ai_tema_id', null);   // nová AI vlákna řídí ai-forum.js
  if (threadsErr) {
    // Chyba databáze se nesmí tvářit jako „žádná vlákna“
    console.error('[auto-reply] Chyba při načtení vláken:', threadsErr.message);
    return { statusCode: 500 };
  }
  if (!threads || threads.length === 0) {
    console.log('[auto-reply] Žádná aktivní vlákna.');
    return { statusCode: 200 };
  }

  const replyCutoff = new Date(Date.now() - STALE_REPLY_DAYS * 24 * 60 * 60 * 1000).toISOString();

  // Rozdělíme vlákna na dvě skupiny:
  // noReply — vlákna bez jediné bot odpovědi (nejvyšší priorita)
  // stale   — vlákna s odpověďmi, ale bez aktivity ≥ STALE_REPLY_DAYS
  // waiting — vlákna s odpověďmi, která ještě nejsou „stará“, ale mají volnou kapacitu (záloha, aby se vždy bylo kam přidat)
  const noReplyThreads = [];
  const staleThreads = [];
  const waitingThreads = [];
  const lastActivityOf = new Map();   // id vlákna → čas poslední zprávy

  for (const thread of threads) {
    // Vlákno bez botů nelze obsloužit; nesmí zabírat místo v běhu (přidej bota v administraci fóra)
    const { count: botsInThread } = await supabase
      .from('bots').select('*', { count: 'exact', head: true }).eq('thread_id', thread.id);
    if (!botsInThread) {
      console.warn('[auto-reply] Vlákno', thread.id, 'nemá žádné boty, přeskakuji.');
      continue;
    }

    const { count: botCount } = await supabase
      .from('messages').select('*', { count: 'exact', head: true })
      .eq('thread_id', thread.id).eq('sender_type', 'bot');

    // Limit odpovědí má každé vlákno vlastní (bot_reply_limit), BOT_REPLY_LIMIT platí jen u vláken bez něj
    if ((botCount || 0) >= (thread.bot_reply_limit || BOT_REPLY_LIMIT)) {
      // Limit dosažen — deaktivovat aby se příště vynechalo
      await supabase.from('threads').update({ bot_mode: 'disabled' }).eq('id', thread.id);
      continue;
    }

    if ((botCount || 0) === 0) {
      noReplyThreads.push(thread);
      continue;
    }

    const { data: lastMsg } = await supabase
      .from('messages').select('created_at, sender_type').eq('thread_id', thread.id)
      .order('created_at', { ascending: false }).limit(1).maybeSingle();
    const lastActivity = lastMsg ? lastMsg.created_at : thread.created_at;
    // Poslední příspěvek je bota a vlákno má jen jednoho bota: odpověď by byla bota sobě, počká se na člověka
    if (lastMsg && lastMsg.sender_type === 'bot' && botsInThread === 1) {
      console.log('[auto-reply] Vlákno', thread.id, 'má jednoho bota a ten psal naposledy, přeskakuji.');
      continue;
    }
    // Po příspěvku bota se nepíše dřív než za BOT_MIN_GAP_HOURS
    if (lastMsg && lastMsg.sender_type === 'bot' && new Date(lastActivity).getTime() > Date.now() - MIN_GAP_HOURS * 3600 * 1000) {
      continue;
    }
    lastActivityOf.set(thread.id, lastActivity);
    if (lastActivity < replyCutoff) {
      staleThreads.push(thread);
    } else if (new Date(lastActivity).getTime() < Date.now() - MIN_GAP_HOURS * 3600 * 1000) {
      waitingThreads.push({ thread, lastActivity });
    }
  }

  // Seřadit obě skupiny od nejnovějšího
  noReplyThreads.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  staleThreads.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

  // Vybrat: nejprve bez odpovědi, pak stale — dohromady max MAX_THREADS_PER_RUN
  const toProcess = [];
  for (const t of [...noReplyThreads, ...staleThreads]) {
    if (toProcess.length >= MAX_THREADS_PER_RUN) break;
    toProcess.push(t);
  }

  // Oživení staršího vlákna: jedno místo v běhu dostane vlákno s nejstarší aktivitou, i když by ho jinak předběhla novější vlákna
  const dormant = staleThreads.slice().sort((x, y) => new Date(lastActivityOf.get(x.id)) - new Date(lastActivityOf.get(y.id)))[0];
  if (dormant && !toProcess.includes(dormant)) {
    if (toProcess.length >= MAX_THREADS_PER_RUN) toProcess[MAX_THREADS_PER_RUN - 1] = dormant;
    else toProcess.push(dormant);
    console.log('[auto-reply] Oživuji starší vlákno', dormant.id);
  }

  // Když není žádné vlákno bez odpovědi ani „staré“, přidá se odpověď do vlákna s nejstarší aktivitou
  if (toProcess.length === 0 && waitingThreads.length > 0) {
    waitingThreads.sort((a, b) => new Date(a.lastActivity) - new Date(b.lastActivity));
    toProcess.push(waitingThreads[0].thread);
    console.log('[auto-reply] Záložní výběr vlákna', waitingThreads[0].thread.id);
  }

  console.log('[auto-reply] Bez odpovědi:', noReplyThreads.length,
              '| Stale:', staleThreads.length,
              '| Záloha:', waitingThreads.length,
              '| Zpracovávám:', toProcess.length);

  for (const thread of toProcess) {
    try {
      const result = await botReply(supabase, thread.id);
      console.log('[auto-reply] Vlákno', thread.id, '→', result.ok ? 'ok (' + result.bot + ')' : 'přeskočeno (' + result.reason + ')');
    } catch (err) {
      console.error('[auto-reply] Chyba ve vlákně', thread.id, err.message);
    }
  }

  return { statusCode: 200 };
};

exports.handler = schedule('0 10 */2 * *', handler);
