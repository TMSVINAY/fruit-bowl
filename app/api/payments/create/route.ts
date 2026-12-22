import { apiSuccess, assertSameOrigin, getClientIp, handleApiError, readJson } from '@/lib/api';
import { requireApiUser } from '@/lib/auth';
import { createPaymentIntent } from '@/lib/payments';
import { paymentCreateSchema } from '@/lib/validation';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireApiUser(['CUSTOMER']);
    const input = paymentCreateSchema.parse(await readJson(request));
    const intent = await createPaymentIntent(
      { id: user.id, name: user.name, email: user.email, mobile: user.mobile },
      input,
      getClientIp(request),
    );
    return apiSuccess({ intent });
  } catch (error) {
    return handleApiError(error);
  }
}
