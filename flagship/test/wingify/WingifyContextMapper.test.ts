import { expect, it, describe } from '@jest/globals';
import { Flagship } from '../../src/main/Flagship';
import { VisitorAbstract } from '../../src/visitor/VisitorAbstract';
import { WingifyContextMapper } from '../../src/wingify/WingifyContextMapper';
import { Visitor } from '../../src/visitor/Visitor';

const getVisitorDelegate = (visitor: Visitor): VisitorAbstract =>
  (visitor as unknown as { visitorDelegate: VisitorAbstract }).visitorDelegate;

describe('WingifyContextMapper', () => {
  it('maps wingifyUserContext passed to Flagship.newVisitor into the Wingify context', () => {
    const visitor = Flagship.newVisitor({
      visitorId: 'visitor-1',
      context: {
        plan: 'premium',
        userAgent: 'test-agent',
        ipAddress: '1.1.1.1'
      },
      hasConsented: true,
      wingifyUserContext: {
        bucketingSeed: 'company-abc',
        sessionId: 1728000000,
        postSegmentationVariables: ['plan'],
        variationTargetingVariables: { tier: 'gold' }
      }
    });

    const wingifyContext = WingifyContextMapper.mapContext(getVisitorDelegate(visitor));

    expect(wingifyContext).toEqual(expect.objectContaining({
      id: 'visitor-1',
      hasConsented: true,
      userAgent: 'test-agent',
      ipAddress: '1.1.1.1',
      bucketingSeed: 'company-abc',
      sessionId: 1728000000,
      postSegmentationVariables: ['plan'],
      variationTargetingVariables: { tier: 'gold' }
    }));
    expect(wingifyContext.customVariables).toEqual(expect.objectContaining({ plan: 'premium' }));
  });

  it('sends hasConsented false when Flagship consent is false or omitted', () => {
    const notConsented = Flagship.newVisitor({
      visitorId: 'visitor-2',
      hasConsented: false
    });
    const omitted = Flagship.newVisitor({ visitorId: 'visitor-3' } as Parameters<typeof Flagship.newVisitor>[0]);

    expect(WingifyContextMapper.mapContext(getVisitorDelegate(notConsented)).hasConsented).toBe(false);
    expect(WingifyContextMapper.mapContext(getVisitorDelegate(omitted)).hasConsented).toBe(false);
  });

  it('omits Wingify-only fields when wingifyUserContext is not provided', () => {
    const visitor = Flagship.newVisitor({
      visitorId: 'visitor-4',
      hasConsented: true
    });
    const wingifyContext = WingifyContextMapper.mapContext(getVisitorDelegate(visitor));

    expect(wingifyContext).not.toHaveProperty('bucketingSeed');
    expect(wingifyContext).not.toHaveProperty('sessionId');
    expect(wingifyContext).not.toHaveProperty('postSegmentationVariables');
    expect(wingifyContext).not.toHaveProperty('variationTargetingVariables');
  });
});
