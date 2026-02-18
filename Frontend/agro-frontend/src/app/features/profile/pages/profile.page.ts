import { CommonModule } from '@angular/common';
import { Component, computed } from '@angular/core';
import { AuthService } from '../../../core/auth/auth.service';

import { CardModule } from 'primeng/card';
import { DividerModule } from 'primeng/divider';
import { ToastModule } from 'primeng/toast';
import { MessageService } from 'primeng/api';

@Component({
  standalone: true,
  selector: 'app-profile-page',
  imports: [CommonModule, CardModule, DividerModule, ToastModule],
  providers: [MessageService],
  templateUrl: './profile.page.html',
  styleUrl: './profile.page.scss',
})
export class ProfilePage {
  user = computed(() => this.auth.getUser());
  account = computed(() => this.auth.getAccount());

  constructor(public auth: AuthService, private toast: MessageService) {}

  // -------------------------
  // Safe display helpers
  // -------------------------
  displayName(): string {
    return this.user()?.name ?? '—';
  }

  displayEmail(): string {
    return this.user()?.email ?? '—';
  }

  initials(): string {
    const name = (this.displayName() || '').trim();
    if (!name || name === '—') return 'U';
    const parts = name.split(/\s+/).filter(Boolean);
    const a = parts[0]?.[0] ?? 'U';
    const b = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
    return (a + b).toUpperCase();
  }

  tenantId(): string {
    return (this.account() as any)?.tenantId ?? '—';
  }

  homeAccountId(): string {
    return (this.account() as any)?.homeAccountId ?? '—';
  }

  claims(): Record<string, unknown> {
    const acc: any = this.account() as any;
    return (acc?.idTokenClaims ?? acc?.claims ?? {}) as Record<string, unknown>;
  }

  preferredUsername(): string {
    const c: any = this.claims();
    return (c?.preferred_username || c?.upn || c?.email || this.user()?.email || '—') as string;
  }

  expDateText(): string {
    const c: any = this.claims();
    const exp = c?.exp;
    if (!exp || typeof exp !== 'number') return '—';
    return new Date(exp * 1000).toLocaleString();
  }

  // -------------------------
  // Sanitização (remove / mascara)
  // -------------------------
  private readonly sensitiveKeys = new Set<string>([
    // tokens / secrets
    'idToken',
    'accessToken',
    'refreshToken',
    'secret',
    'clientSecret',
    'assertion',
    'popToken',
    'sshKey',
    'privateKey',

    // headers / auth
    'authorization',
    'Authorization',

    // genéricos
    'token',
    'tokens',
  ]);

  private sanitizeDeep(input: any, depth = 0): any {
    if (depth > 6) return '[MaxDepth]';
    if (input === null || input === undefined) return input;

    if (typeof input === 'string') {
      // mascara strings gigantes (ex.: JWT grande)
      if (input.length > 220) return `${input.slice(0, 60)}… (${input.length} chars)`;
      return input;
    }

    if (typeof input !== 'object') return input;

    if (Array.isArray(input)) {
      return input.map((x) => this.sanitizeDeep(x, depth + 1));
    }

    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(input)) {
      if (this.sensitiveKeys.has(k)) {
        out[k] = '[REMOVIDO]';
        continue;
      }
      out[k] = this.sanitizeDeep(v, depth + 1);
    }
    return out;
  }

  private prettyJson(obj: any): string {
    try {
      return JSON.stringify(obj, null, 2);
    } catch {
      return String(obj);
    }
  }

  safeAccountJson(): string {
    const safe = this.sanitizeDeep(this.account());
    return this.prettyJson(safe);
  }

  safeClaimsJson(): string {
    const safe = this.sanitizeDeep(this.claims());
    return this.prettyJson(safe);
  }

  // -------------------------
  // Copy actions
  // -------------------------
  async copyAccount(): Promise<void> {
    await this.copyToClipboard(this.safeAccountJson(), 'Account copiado!');
  }

  async copyClaims(): Promise<void> {
    await this.copyToClipboard(this.safeClaimsJson(), 'Claims copiado!');
  }

  private async copyToClipboard(text: string, successMsg: string): Promise<void> {
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        // fallback simples
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }

      this.toast.add({ severity: 'success', summary: 'OK', detail: successMsg, life: 1800 });
    } catch {
      this.toast.add({ severity: 'error', summary: 'Erro', detail: 'Falha ao copiar.', life: 2200 });
    }
  }
}
