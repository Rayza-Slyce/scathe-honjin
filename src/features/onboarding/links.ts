import {
  TORN_CUSTOM_KEY_SELECTIONS,
} from '../../api/torn/onboarding'

const userSelections =
  TORN_CUSTOM_KEY_SELECTIONS.user.join(',')

const factionSelections =
  TORN_CUSTOM_KEY_SELECTIONS.faction.join(',')

export const TORN_CUSTOM_KEY_URL =
  'https://www.torn.com/preferences.php' +
  '#tab=api?step=addNewKey' +
  '&title=SCATHE-HONJIN' +
  `&user=${userSelections}` +
  `&faction=${factionSelections}` +
  // Torn's custom-key builder uses this separate option for private fields
  // inside selected endpoints, including hof.battle_stats required by FFScouter.
  // Selecting hof alone does not include those fields on newly created keys.
  '&sensitiveData=1'

export const FFSCOUTER_POLICY_URL =
  'https://ffscouter.com/'
