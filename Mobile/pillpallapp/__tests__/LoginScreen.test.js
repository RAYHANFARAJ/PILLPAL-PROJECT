import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { ActivityIndicator, Alert, Text, TextInput, TouchableOpacity } from 'react-native';
import LoginScreen from '../src/screens/auth/LoginScreen';
import { login, getUserRole } from '../src/api/auth';
import { initFCM } from '../src/utils/fcm';

jest.mock('react-native-vector-icons/MaterialIcons', () => 'Icon');

jest.mock('../src/api/auth', () => ({
  login: jest.fn(),
  getUserRole: jest.fn(),
}));

jest.mock('../src/utils/fcm', () => ({
  initFCM: jest.fn(),
}));

const createDeferred = () => {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

const flushMicrotasks = () => new Promise((resolve) => setImmediate(resolve));

const getTextContent = (node) =>
  node.findAllByType(Text).map((t) =>
    Array.isArray(t.props.children) ? t.props.children.join('') : String(t.props.children ?? '')
  );

describe('LoginScreen - M-AUTH-05: request in progress', () => {
  let mockNavigation;
  let alertSpy;
  let tree;

  beforeEach(() => {
    jest.clearAllMocks();
    tree = null;
    mockNavigation = {
      replace: jest.fn(),
      navigate: jest.fn(),
    };
    alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });

  afterEach(async () => {
    if (tree) {
      await ReactTestRenderer.act(async () => {
        tree.unmount();
      });
    }
    alertSpy.mockRestore();
  });

  test('M-AUTH-05: disables login button and shows spinner while pending, then resets after resolution', async () => {
    const deferredLogin = createDeferred();
    login.mockReturnValue(deferredLogin.promise);
    initFCM.mockResolvedValue(undefined);
    getUserRole.mockResolvedValue('ROLE_PATIENT');

    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(<LoginScreen navigation={mockNavigation} />);
    });

    const root = tree.root;
    const emailInput = root.findAllByType(TextInput).find((i) => i.props.placeholder === 'Email');
    const passwordInput = root.findAllByType(TextInput).find((i) => i.props.placeholder === 'Mot de passe');

    await ReactTestRenderer.act(async () => {
      emailInput.props.onChangeText('patient@pillpall.test');
      passwordInput.props.onChangeText('Secret123!');
    });

    const getLoginButton = () => root.findAllByType(TouchableOpacity)[0];

    expect(getLoginButton().props.disabled).toBe(false);
    expect(getTextContent(getLoginButton())).toContain('Se connecter');
    expect(getLoginButton().findAllByType(ActivityIndicator)).toHaveLength(0);

    // Trigger login while keeping the promise pending
    await ReactTestRenderer.act(async () => {
      getLoginButton().props.onPress();
    });

    expect(login).toHaveBeenCalledTimes(1);
    expect(login).toHaveBeenCalledWith('patient@pillpall.test', 'Secret123!');
    expect(getLoginButton().props.disabled).toBe(true);
    expect(getLoginButton().findAllByType(ActivityIndicator)).toHaveLength(1);
    expect(getTextContent(getLoginButton())).not.toContain('Se connecter');

    // Resolve the pending login request
    await ReactTestRenderer.act(async () => {
      deferredLogin.resolve('mock-jwt-token');
      await flushMicrotasks();
    });

    expect(getLoginButton().props.disabled).toBe(false);
    expect(getLoginButton().findAllByType(ActivityIndicator)).toHaveLength(0);
    expect(getTextContent(getLoginButton())).toContain('Se connecter');
    expect(mockNavigation.replace).toHaveBeenCalledWith('Patient');
  });

  test('M-AUTH-05: resets button disabled state and spinner after request rejection', async () => {
    const deferredLogin = createDeferred();
    login.mockReturnValue(deferredLogin.promise);

    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(<LoginScreen navigation={mockNavigation} />);
    });

    const root = tree.root;
    const emailInput = root.findAllByType(TextInput).find((i) => i.props.placeholder === 'Email');
    const passwordInput = root.findAllByType(TextInput).find((i) => i.props.placeholder === 'Mot de passe');

    await ReactTestRenderer.act(async () => {
      emailInput.props.onChangeText('patient@pillpall.test');
      passwordInput.props.onChangeText('WrongPass');
    });

    const getLoginButton = () => root.findAllByType(TouchableOpacity)[0];

    await ReactTestRenderer.act(async () => {
      getLoginButton().props.onPress();
    });

    expect(getLoginButton().props.disabled).toBe(true);
    expect(getLoginButton().findAllByType(ActivityIndicator)).toHaveLength(1);

    await ReactTestRenderer.act(async () => {
      deferredLogin.reject(new Error('Invalid credentials'));
      await flushMicrotasks();
    });

    expect(getLoginButton().props.disabled).toBe(false);
    expect(getLoginButton().findAllByType(ActivityIndicator)).toHaveLength(0);
    expect(getTextContent(getLoginButton())).toContain('Se connecter');
    expect(alertSpy).toHaveBeenCalledWith('Erreur', 'Invalid credentials');
    expect(mockNavigation.replace).not.toHaveBeenCalled();
  });
});
