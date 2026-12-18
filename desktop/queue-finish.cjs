// One-shot, session-only. The main process owns the confirmation and action.
function queueFinish(engine,confirm,powerOff) {
  const armed=new Map();
  function eligible(name) {
    const batch=engine.downloads.filter(d=>d.queue===name);
    return !engine.closing && !engine.jobs.size && batch.length>0 &&
      batch.every(d=>d.status==='complete') &&
      !engine.downloads.some(d=>d.handoff || d.needsReview || ['queued','scheduled'].includes(d.status));
  }
  return {
    set(name,enabled) {
      if (enabled) armed.set(name,Symbol());
      else armed.delete(name);
    },
    list:()=>[...armed.keys()],
    async finished(name) {
      const token=armed.get(name);
      if (!token || !engine.downloads.filter(d=>d.queue===name).every(d=>d.status==='complete')) return;
      try {
        if (eligible(name) && await confirm(name) && armed.get(name)===token && eligible(name))
          await powerOff();
      } finally {
        if (armed.get(name)===token) armed.delete(name);
      }
    }
  };
}
module.exports={queueFinish};
