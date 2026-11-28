import type { SpellBook } from './SpellBook.ts';

export class SharedBindings {
  private version = '';
  private reading = false;
  private publishing = false;
  private revision = 0;
  constructor(private book: SpellBook) {
    void this.refresh();
    window.setInterval(() => { if (!document.hidden) void this.refresh(); }, 15000);
  }
  private async refresh(): Promise<void> {
    if (this.reading || this.publishing) return;
    this.reading = true;
    const revision = this.revision;
    try {
      const response = await fetch('/api/spell-bindings', { cache: 'no-store' });
      if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) return;
      const { version, bindings } = await response.json();
      if (revision === this.revision && version && version !== this.version && this.book.applyShared(bindings)) this.version = version;
    } catch { /* Offline play uses the current assignments. */ }
    finally { this.reading = false; }
  }
  async publish(key: string): Promise<string> {
    if (this.publishing) return 'Publishing…';
    this.publishing = true;
    this.revision++;
    try {
      const bindings = Object.fromEntries(this.book.spells.map(s => [s.id,this.book.gestureFor(s.id)?.id]));
      const response = await fetch('/api/spell-bindings', {method:'PUT',headers:{'Content-Type':'application/json', Authorization:'Bearer '+key},body:JSON.stringify({version:this.version,bindings})});
      if (response.status === 403) return 'The publishing key was declined.';
      if (response.status === 409) return 'Another developer published first. Review the latest assignments and try again.';
      if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) return 'Shared publishing is unavailable. Your assignments are saved on this device.';
      this.version = (await response.json()).version;
      return 'Published. Active games receive these assignments within 15 seconds.';
    } catch { return 'Unable to reach shared storage. Your assignments are saved on this device.'; }
    finally { this.publishing = false; }
  }
}
