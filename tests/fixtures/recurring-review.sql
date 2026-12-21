-- Load only into a fresh, migrated local demo database. All amounts are synthetic.
INSERT INTO accounts(id,name,type,currency,balance,updated_at) VALUES
 ('cash','CASH','cash','HUF',65000,unixepoch()*1000),
 ('rev','Wallet HUF','cash','HUF',112000,unixepoch()*1000),
 ('wise','Savings HUF','cash','HUF',250000,unixepoch()*1000);
INSERT INTO categories(id,name,icon,type) VALUES
 ('sub','Subscription','📱','expense'),('side','side','💻','income'),
 ('food','Groceries','🛒','expense'),('health','Health','🩻','expense'),('life','Lifestyle','✨','expense');
INSERT INTO recurring_schedules(id,type,frequency,day_of_month,account_id,category_id,amount,description,created_at,last_processed_date,estimate_method)
 VALUES ('plus','transaction','monthly',CAST(strftime('%d','now','-2 days') AS INTEGER),'rev','sub',-8900,
 'OpenAI GPT Plus',unixepoch('now','-1 month')*1000,date('now','-2 days'),'last');
INSERT INTO transactions(id,account_id,category_id,amount,description,date,status,pending_kind,review_source,review_batch_id,linked_transaction_id,created_at,updated_at)
VALUES
 ('demo-life','rev','life',-980,'Corner shop',date('now','-2 days'),'pending','mcp_review','chatgpt_mcp','demo',NULL,unixepoch()*1000,unixepoch()*1000),
 ('demo-out','wise',NULL,-20000,'Wallet transfer',date('now','-1 day'),'pending','mcp_review','chatgpt_mcp','demo','demo-in',unixepoch()*1000,unixepoch()*1000),
 ('demo-in','rev',NULL,20000,'Wallet transfer',date('now','-1 day'),'pending','mcp_review','chatgpt_mcp','demo','demo-out',unixepoch()*1000,unixepoch()*1000),
 ('demo-rev','rev','side',10000,'side',date('now','+0 days'),'pending','mcp_review','chatgpt_mcp','demo',NULL,unixepoch()*1000,unixepoch()*1000),
 ('demo-health','rev','health',-3600,'Pharmacy',date('now','+0 days'),'pending','mcp_review','chatgpt_mcp','demo',NULL,unixepoch()*1000,unixepoch()*1000),
 ('demo-food','rev','food',-5600,'Supermarket',date('now','+0 days'),'pending','mcp_review','chatgpt_mcp','demo',NULL,unixepoch()*1000,unixepoch()*1000),
 ('demo-cash','cash','side',25000,'side',date('now','+0 days'),'pending','mcp_review','chatgpt_mcp','demo',NULL,unixepoch()*1000,unixepoch()*1000);
INSERT INTO transactions(id,account_id,category_id,amount,description,date,status,review_source,schedule_id,occurrence_date,estimated_amount,created_at,updated_at)
 VALUES ('27696fab-e261-4276-8542-4c197650c17b','rev','sub',-8975,'OpenAI GPT Plus',date('now','-1 day'),'pending',
 'chatgpt_mcp','plus',date('now','-2 days'),-8900,unixepoch('now','-2 days')*1000,unixepoch()*1000);
