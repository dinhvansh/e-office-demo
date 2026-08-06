/** Runtime V2 currently supports sequential steps with ALL participants only. */
class SigningProgressService {
  async getSignerStepCompletionConfig(documentId: number, signingOrder: number) {
    void documentId;
    void signingOrder;
    return { completionMode: 'all' as const, minRequired: 1 };
  }

  isSignerStatusComplete(status?: string | null) {
    return status === 'signed' || status === 'completed';
  }
}

export const signingProgressService = new SigningProgressService();
