import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { ActivityIndicator, Alert, Text, TouchableOpacity } from 'react-native';
import IntakesScreen from '../src/screens/patient/IntakesScreen';
import { getMedications, getIntakes, confirmIntake } from '../src/api/patient';

jest.mock('react-native-vector-icons/MaterialIcons', () => 'Icon');

jest.mock('../src/api/patient', () => ({
  getMedications: jest.fn(),
  getIntakes: jest.fn(),
  confirmIntake: jest.fn(),
}));

jest.mock('../src/utils/auth', () => ({
  logout: jest.fn(),
}));

const flushMicrotasks = () => new Promise((resolve) => setImmediate(resolve));

const getAllTexts = (root) =>
  root.findAllByType(Text).map((t) =>
    Array.isArray(t.props.children) ? t.props.children.join('') : String(t.props.children ?? '')
  );

describe('IntakesScreen', () => {
  let mockNavigation;
  let alertSpy;
  let consoleErrorSpy;
  let tree;

  beforeEach(() => {
    jest.clearAllMocks();
    tree = null;
    mockNavigation = {
      replace: jest.fn(),
      navigate: jest.fn(),
    };
    alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(async () => {
    if (tree) {
      await ReactTestRenderer.act(async () => {
        tree.unmount();
      });
    }
    alertSpy.mockRestore();
    consoleErrorSpy.mockRestore();
  });

  test('M-PRISE-02: empty API list shows a clear empty state and no error', async () => {
    getMedications.mockResolvedValue({ data: [] });
    getIntakes.mockResolvedValue({ data: [] });

    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <IntakesScreen navigation={mockNavigation} route={{}} />
      );
      await flushMicrotasks();
    });

    const root = tree.root;
    const texts = getAllTexts(root);

    expect(root.findAllByType(ActivityIndicator)).toHaveLength(0);
    expect(texts).toContain('Aucune prescription trouvée');
    expect(alertSpy).not.toHaveBeenCalled();
    expect(texts.some((t) => /erreur|impossible|échec/i.test(t))).toBe(false);
  });

  test('M-PRISE-04: network error shows an explicit error state without crashing', async () => {
    getMedications.mockRejectedValue(new Error('Network Error'));
    getIntakes.mockResolvedValue({ data: [] });

    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <IntakesScreen navigation={mockNavigation} route={{}} />
      );
      await flushMicrotasks();
    });

    const root = tree.root;
    const texts = getAllTexts(root);

    // Must stop loading and not crash
    expect(root.findAllByType(ActivityIndicator)).toHaveLength(0);
    expect(alertSpy).toHaveBeenCalledWith('Erreur', 'Impossible de charger les données');

    // An explicit error state must be visible in the screen UI rather than the empty-list state
    expect(texts.some((t) => /erreur|impossible|échec/i.test(t))).toBe(true);
    expect(texts).not.toContain('Aucune prescription trouvée');
  });

  test('M-PRISE-05: failed confirmation leaves intake unconfirmed, shows error, and allows retry', async () => {
    getMedications.mockResolvedValue({
      data: [
        {
          id: 1,
          medication: 'Doliprane',
          dosage: '500mg',
          startDate: '2026-01-10',
          endDate: '2026-01-10',
          doseTimes: [{ hour: 8, minute: 0 }],
        },
      ],
    });
    getIntakes.mockResolvedValue({ data: [] });
    confirmIntake.mockRejectedValueOnce(new Error('Server unavailable'));

    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <IntakesScreen navigation={mockNavigation} route={{}} />
      );
      await flushMicrotasks();
    });

    const root = tree.root;
    const findConfirmButton = () =>
      root
        .findAllByType(TouchableOpacity)
        .find((btn) =>
          btn
            .findAllByType(Text)
            .some((t) => t.props.children === 'Confirmer' || t.props.children === 'Pris')
        );

    expect(getAllTexts(root)).toContain('Doliprane');
    expect(getAllTexts(root)).toContain('Heure réelle : Non prise');
    expect(findConfirmButton().props.disabled).toBe(false);

    // First confirmation attempt fails
    await ReactTestRenderer.act(async () => {
      findConfirmButton().props.onPress();
      await flushMicrotasks();
    });

    expect(confirmIntake).toHaveBeenCalledTimes(1);
    expect(confirmIntake).toHaveBeenCalledWith('1-2026-01-10-08:00');
    expect(alertSpy).toHaveBeenCalledWith('Erreur', 'Échec de la confirmation');

    // Intake must NOT be marked confirmed
    const textsAfterFail = getAllTexts(root);
    expect(textsAfterFail).not.toContain('Pris');
    expect(textsAfterFail).toContain('Confirmer');
    expect(textsAfterFail).toContain('Heure réelle : Non prise');
    expect(findConfirmButton().props.disabled).toBe(false);

    // Retry succeeds
    confirmIntake.mockResolvedValueOnce({ data: { status: 'CONFIRMED' } });
    await ReactTestRenderer.act(async () => {
      findConfirmButton().props.onPress();
      await flushMicrotasks();
    });

    expect(confirmIntake).toHaveBeenCalledTimes(2);
    expect(alertSpy).toHaveBeenCalledWith('Succès', 'Prise confirmée');
    expect(getAllTexts(root)).toContain('Pris');
    expect(findConfirmButton().props.disabled).toBe(true);
  });
});
