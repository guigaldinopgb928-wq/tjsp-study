export function formatStudyTime(seconds:number) {
  const total=Math.max(0,Math.floor(seconds));
  if(total<60)return `${total} s`;
  if(total<3600)return `${Math.floor(total/60)} min ${total%60} s`;
  return `${Math.floor(total/3600)} h ${Math.floor(total%3600/60)} min`;
}
