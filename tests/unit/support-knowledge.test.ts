import { describe, expect, it } from 'vitest';
import { ASSISTANT_FALLBACK, findKnowledgeAnswer, KNOWLEDGE } from '@/lib/support-knowledge';

describe('AgreedLink Assistant knowledge base', () => {
  it('answers the quick questions from the official knowledge base', () => {
    expect(findKnowledgeAnswer('What is AgreedLink?')).toContain('freelancers and small businesses');
    expect(findKnowledgeAnswer('How much does it cost?')).toContain('₦14,000');
    expect(findKnowledgeAnswer('How do I create an agreement?')).toContain('Create agreement');
  });

  it('never presents the deposit-in-one-link as live', () => {
    const answer = findKnowledgeAnswer('How can I collect a deposit?') ?? '';
    expect(answer).toMatch(/being built and tested/);
    expect(answer).not.toMatch(/you can pay.*in the same link|is live on your account/i);
  });

  it('never presents the revision counter as live', () => {
    const answer = findKnowledgeAnswer('How do I request a change?') ?? '';
    expect(answer).toMatch(/being tested/);
  });

  it('says a balance checkout does not exist yet', () => {
    expect(findKnowledgeAnswer('How do I pay the balance?')).toMatch(/not available yet/);
  });

  it('falls back honestly for questions it cannot answer', () => {
    expect(findKnowledgeAnswer('What is the weather in London?')).toBeNull();
    expect(ASSISTANT_FALLBACK).toMatch(/don't want to guess/);
  });

  it('never claims to be human and never gives legal advice', () => {
    const legal = findKnowledgeAnswer('Is my agreement legally enforceable?') ?? '';
    expect(legal).toMatch(/not a law firm/);
    expect(legal).toMatch(/qualified lawyer/);
    for (const entry of KNOWLEDGE) expect(entry.answer).not.toMatch(/I am a human|as a human representative/i);
  });
});
