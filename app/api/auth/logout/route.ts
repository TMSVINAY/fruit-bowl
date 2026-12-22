import { apiSuccess, assertSameOrigin, handleApiError } from '@/lib/api';
import { destroyCurrentSession } from '@/lib/auth';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    await destroyCurrentSession();
    return apiSuccess({ message: 'Signed out.' });
  } catch (error) {
    return handleApiError(error);
  }
}
