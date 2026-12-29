/**
 * A date for the `replacements` of a raw query. Sequelize writes a Date there in the
 * server's local time, but the database holds UTC. (Model queries get it right.)
 */
export function utcForSql(date: Date) {
  return date.toISOString().slice(0, 23).replace("T", " ");
}
