# Impact map: Workflow song song theo khối

## API và UI

- Workflow CRUD/clone/get round-trip `blocks[].steps[]`, completion policy và minimum N.
- API step cũ vẫn tạo một block tuần tự để không mất dữ liệu.
- Workflow Studio hiển thị block từ trái sang phải, step song song trong block và suy ra nhãn Tuần tự/Song song/Kết hợp.
- Document flow trả runtime block, step và task status, gồm `SKIPPED` và `skip_reason`.

## Template và runtime

- Template: `workflow_blocks`; step có `workflow_block_id`, `order_in_block` và participant policy.
- Runtime: `workflow_instance_blocks`; instance step/task snapshot policy, eligible count và cờ tính policy.
- Runtime V2 tiếp tục là nguồn sự thật cho actor/action eligibility.

## Tenant và transaction

- Mọi block/step/task lookup và mutation có tenant predicate hoặc composite tenant FK.
- Mutation lấy `workflow_instances ... FOR UPDATE` trước side effect database.
- Audit và outbox intent được ghi cùng transaction với state transition.

## Signing, storage và artifact

- Internal electronic, internal USB Token và external OTP bind vào active task.
- Policy skip thu hồi credential/session qua outbox; artifact đã commit không bị xóa.
- Nhiều USB signer dùng một artifact lane theo sign request, source hash và revision.
- Artifact cuối chỉ phát sinh sau runtime completion.

## Migration và tương thích

- Migration additive, backfill một block `ALL` cho mỗi step cũ.
- Active runtime backfill dưới maintenance gate; preflight fail-fast và postflight đối chiếu.
- `approval_mode` chỉ còn projection tương thích; không suy diễn legacy `parallel` thành block.

## Quality gates

- Unit/contract: policy, transition, eligible snapshot, clone/API round-trip.
- PostgreSQL: backfill, tenant FK, ANY/MINIMUM_N, race, idempotency, cleanup outbox, USB lane.
- Frontend: typecheck/lint và Playwright cho canvas block, policy, responsive/keyboard.
- Packaging: migration rehearsal, Docker build, health check và golden-path UAT.
