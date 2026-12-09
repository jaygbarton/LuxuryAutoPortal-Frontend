import { buildApiUrl } from './queryClient';
export const personalFields = ['tshirtSize','phoneOwner','representative','heardAboutUs','streetAddress','city','state','zipCode','birthday','emergencyContactName','emergencyContactPhone'];
export const questionnaireFields = ['acquisitionPlan','knowsPlannedCar','plannedVehicleYear','plannedVehicleMake','plannedVehicleModel','requirementsAcknowledged'];
export const applicantUser = (user:any) => !!user && (user.isApplicant === true || user.roleName === 'LYC Applicant');
export async function lycRequest(path:string,method='GET',body?:unknown) {
  const response=await fetch(buildApiUrl(path),{method,credentials:'include',headers:{'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
  const result=await response.json().catch(()=>null);
  if(!result || typeof result!=='object' || Array.isArray(result)) throw new Error(response.status===401?'Your session expired. Please sign in again.':`The server returned an unexpected response (HTTP ${response.status}). ${method==='GET'?'Refresh to check the current status.':'The save result is unconfirmed. Check the current status before trying again.'}`);
  if(!response.ok || result.success===false) throw new Error(result.error || result.message || 'Unable to save. Please try again.');
  return result;
}
/** Keep login/signup continuation local: the onboarding workspace, a booking's checkout, and One-Way Rentals. */
export function lycNext(value:string|null, fallback='/lyc/status') {
  if(!value) return fallback;
  return /^\/(?:onboarding|salt-lake-city\/onboarding|wilmington-nc\/onboarding|lyc\/(?:status|profile|records)|book\/checkout\/[A-Za-z0-9_-]{20,64}|one-way-rentals(?:\/[A-Za-z0-9_-]+){0,3})(?:\?[^#]*)?$/.test(value) ? value : fallback;
}
