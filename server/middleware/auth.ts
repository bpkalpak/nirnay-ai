import type { Request, Response, NextFunction } from 'express';
import { createClient } from '@supabase/supabase-js';
import type { DataRepository } from '../storage/repository.js';
import { LocalFileRepository } from '../storage/localFileRepository.js';
import { SupabaseRepository } from '../storage/supabaseRepository.js';

export interface AuthenticatedUser {
  id: string;
  email: string;
  fullName?: string;
  role?: string;
}

export interface RequestWithAuth extends Request {
  user?: AuthenticatedUser;
  repo: DataRepository;
}

export function createAuthMiddleware() {
  const url = process.env.SUPABASE_URL?.trim();
  const anonKey = process.env.SUPABASE_ANON_KEY?.trim();
  const secret = process.env.SUPABASE_SECRET_KEY?.trim();
  const local = process.env.NODE_ENV !== 'production' && !url && !anonKey && !secret;
  const localRepo = local ? new LocalFileRepository() : undefined;
  if (!local && (!url || !anonKey || !secret)) {
    throw new Error('Configure SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SECRET_KEY.');
  }
  const auth = local ? undefined : createClient(url!, anonKey!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  }).auth;

  return async (req: Request, res: Response, next: NextFunction) => {
    if (req.method === 'GET' && req.path === '/health') return next();
    if (localRepo) {
      (req as RequestWithAuth).repo = localRepo;
      return next();
    }
    const token = /^Bearer ([^\s]+)$/i.exec(req.headers.authorization || '')?.[1];
    if (!token) {
      res.status(401).json({ error: 'Sign in to access your workspace.' });
      return;
    }
    try {
      const { data: { user }, error } = await auth!.getUser(token);
      if (error || !user) {
        res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' });
        return;
      }
      (req as RequestWithAuth).user = {
        id: user.id, email: user.email || '', fullName: user.email || user.id, role: 'Decision owner',
      };
      (req as RequestWithAuth).repo = new SupabaseRepository(url!, anonKey!, token, user.id, secret!);
      next();
    } catch {
      res.status(503).json({ error: 'Authentication service unavailable.' });
    }
  };
}
