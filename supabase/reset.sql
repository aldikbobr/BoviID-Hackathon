-- Очистить все данные перед повторным переносом (запускать только осознанно). Пользователи и роли остаются.
truncate groups, bulls, animals, inseminations, calvings, milk_tests, treatments,
  vet_events, movements, exits, import_issues, audit_log restart identity cascade;
