-- Kiểm thử migration 10700 (bọc transaction, cuối cùng raise để rollback). Chạy: execute_sql nguyên file.
do $$
declare ok int := 0; bad int := 0; n int; v_err text;
begin
  -- 1. kavix_reader đọc được view, chỉ thấy KAVIX
  set local role kavix_reader;
  select count(*) into n from integ.v_kavix_mes_export where brand <> 'KAVIX';
  if n = 0 then ok := ok + 1; else bad := bad + 1; raise notice 'FAIL: view lộ thương hiệu khác'; end if;
  select count(*) into n from integ.v_kavix_mes_export where code like 'F120-%';
  if n > 0 then ok := ok + 1; else bad := bad + 1; raise notice 'FAIL: không thấy F120'; end if;
  select count(*) into n from integ.v_kavix_mes_export where code like 'F120-%' and spec->>'sheath_color' <> 'RAL 2004';
  if n = 0 then ok := ok + 1; else bad := bad + 1; raise notice 'FAIL: % mã F120 không phải RAL 2004', n; end if;
  -- 2. không đọc được bảng gốc
  begin perform 1 from master.products limit 1; bad := bad + 1; raise notice 'FAIL: đọc được master.products';
  exception when insufficient_privilege then ok := ok + 1; end;
  begin perform 1 from sales.sales_orders limit 1; bad := bad + 1; raise notice 'FAIL: đọc được đơn hàng';
  exception when insufficient_privilege or undefined_table then ok := ok + 1; end;
  reset role;
  -- 3. anon / authenticated không đọc được view
  set local role anon;
  begin perform 1 from integ.v_kavix_mes_export limit 1; bad := bad + 1; raise notice 'FAIL: anon đọc được';
  exception when insufficient_privilege then ok := ok + 1; end;
  reset role;
  set local role authenticated;
  begin perform 1 from integ.v_kavix_mes_materials limit 1; bad := bad + 1; raise notice 'FAIL: authenticated đọc được';
  exception when insufficient_privilege then ok := ok + 1; end;
  reset role;
  -- 4. role mặc định chỉ đọc
  select count(*) into n from pg_db_role_setting d join pg_roles r on r.oid = d.setrole
   where r.rolname = 'kavix_reader' and 'default_transaction_read_only=on' = any(d.setconfig);
  if n = 1 then ok := ok + 1; else bad := bad + 1; raise notice 'FAIL: kavix_reader chưa chỉ-đọc'; end if;
  -- 5. câu mô tả LSZH-O không còn "dùng cho HEIZKA" đơn thuần
  select count(*) into n from master.materials where code = 'LSZH-O' and purchase_spec like '%KAVIX F120%';
  if n = 1 then ok := ok + 1; else bad := bad + 1; raise notice 'FAIL: mô tả LSZH-O'; end if;
  raise exception 'KET_QUA_OK dat=% khong_dat=%', ok, bad;
end $$;
